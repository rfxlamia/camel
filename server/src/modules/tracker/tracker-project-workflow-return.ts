// #472 (R6): a customized project returns to the workspace's columns. Its cards
// move under the R0 rules and its own columns are retired.
import { type Request, type Response, Router } from "express";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { reopenManyAncestorsField } from "../../lib/ancestor-reopening.js";
import { moveColumnsField } from "../../lib/column-mapping.js";
import {
	checkProjectManager,
	manageRefusal,
} from "../../lib/project-manage-access.js";
import { confirmMoveField } from "../../lib/project-move.js";
import { ReopenRefused } from "../../lib/reopen-ancestor.js";
import { retryWhileBusy, TASKS_BUSY } from "../../lib/retry-while-busy.js";
import {
	lockWorkspaceMutation,
	shareWorkspaceLock,
} from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import {
	announceMappedMoves,
	applyColumnMapping,
	NO_MOVES,
} from "../board/index.js";
import {
	planColumnMoves,
	readColumnReturn,
	retireProjectColumns,
} from "./tracker-project-delete-columns.js";
import { recordProjectActivity } from "./tracker-project-serialize.js";
import { projectIdParam } from "./tracker-schemas.js";

export const trackerProjectWorkflowReturnRouter = Router({ mergeParams: true });

const returnBody = z.object({
	confirm: confirmMoveField,
	moveColumns: moveColumnsField,
	reopenAncestors: reopenManyAncestorsField,
});
type Choices = z.output<typeof returnBody>;

type Input = {
	workspaceId: number;
	actor: AuthUser;
	role: string;
	projectId: number;
};

/** Why the project's columns cannot be returned, else `null`. */
async function refusalOf(trx: DBTransaction, input: Input) {
	const { workspaceId, actor, role, projectId } = input;
	const access = await checkProjectManager(
		trx,
		workspaceId,
		actor.id,
		role,
		projectId,
	);
	return access === "ok" ? null : { kind: access };
}

async function preview(trx: DBTransaction, input: Input) {
	await shareWorkspaceLock(trx, input.workspaceId);
	const refusal = await refusalOf(trx, input);
	if (refusal) return refusal;
	const read = await readColumnReturn(trx, input.workspaceId, input.projectId);
	if (!read) return { kind: "inherited" as const };
	return { kind: "preview" as const, deletion: read.deletion };
}

async function giveBack(trx: DBTransaction, input: Input, choices: Choices) {
	const { workspaceId, actor, projectId } = input;
	// Exclusive: every card write holds a share of this lock until it commits.
	await lockWorkspaceMutation(trx, workspaceId);
	const refusal = await refusalOf(trx, input);
	if (refusal) return refusal;
	const plan = await planColumnMoves(trx, workspaceId, projectId, choices, {
		alwaysConfirm: true,
	});
	if (plan.kind !== "cards") return plan;
	if (!plan.customized) return { kind: "inherited" as const };

	const mapped =
		plan.cards.length === 0
			? NO_MOVES
			: await applyColumnMapping(trx, {
					workspaceId,
					actor,
					cards: plan.cards,
					confirmed: choices.reopenAncestors,
					confirmation: "covered",
				});
	await retireProjectColumns(trx, workspaceId, projectId);
	const { name } = await trx
		.selectFrom("tracker_projects")
		.select("name")
		.where("id", "=", projectId)
		.executeTakeFirstOrThrow();
	await recordProjectActivity(
		trx,
		actor,
		workspaceId,
		"tracker_project_updated",
		{ payload: { projectId, name, columns: "workspace" } },
	);
	return { kind: "ok" as const, mapped };
}

type Result =
	| Awaited<ReturnType<typeof preview>>
	| Awaited<ReturnType<typeof giveBack>>
	| { kind: "busy" }
	| { kind: "refused"; body: object };

/** Every answer but the success of the change. */
function answer(res: Response, result: Exclude<Result, { kind: "ok" }>) {
	switch (result.kind) {
		case "busy":
			return res.status(409).json(TASKS_BUSY);
		case "not_found":
			return res.status(404).json({ error: "Not found" });
		case "forbidden":
			return res.status(403).json(manageRefusal("change its columns"));
		case "inherited":
			return res.status(409).json({
				error: "This project uses the workspace's columns.",
				code: "workflow_inherited",
			});
		case "bad_columns":
			return sendValidationError(res, { error: result.error });
		case "refused":
			return res.status(409).json(result.body);
		case "preview":
			// The GET answers it as it is; the DELETE as a refusal.
			if (res.req.method === "GET") return res.json(result.deletion);
			return res.status(409).json({
				error: "Check where this project's cards go, then confirm.",
				code: "workflow_return",
				...result.deletion,
			});
	}
}

function inputOf(req: Request, projectId: number): Input {
	const { workspaceId, role } = req.workspace!;
	return { workspaceId, role, actor: req.user!, projectId };
}

trackerProjectWorkflowReturnRouter.get(
	"/tracker/projects/:id/workflow/return",
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectIdParam, req.params.id);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const input = inputOf(req, projectId.data);
		const result = await retryWhileBusy(() =>
			db.transaction().execute((trx) => preview(trx, input)),
		);
		return answer(res, result);
	},
);

/** A thrown refusal rolled the whole change back. */
async function applyReturn(input: Input, choices: Choices): Promise<Result> {
	try {
		return await retryWhileBusy(() =>
			db.transaction().execute((trx) => giveBack(trx, input, choices)),
		);
	} catch (error) {
		if (!(error instanceof ReopenRefused)) throw error;
		return { kind: "refused", body: error.body };
	}
}

trackerProjectWorkflowReturnRouter.delete(
	"/tracker/projects/:id/workflow",
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectIdParam, req.params.id);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const body = parseWith(returnBody, req.body ?? {});
		if (!body.ok) return sendValidationError(res, body.body);
		const input = inputOf(req, projectId.data);

		const result = await applyReturn(input, body.data);
		if (result.kind !== "ok") return answer(res, result);

		const { workspaceId, actor } = input;
		await announceMappedMoves(workspaceId, actor, result.mapped);
		await publishEvent(workspaceId, { type: "tracker.project.updated", actor });
		res.status(204).end();
	},
);
