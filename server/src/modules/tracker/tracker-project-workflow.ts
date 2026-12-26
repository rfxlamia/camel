// #472 (R2): a project gets its own workflow as a copy of the workspace's
// columns. Its cards change the column and nothing else.
import { Router } from "express";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { getHumanColumns } from "../../lib/effective-workflow.js";
import {
	checkProjectManager,
	manageRefusal,
} from "../../lib/project-manage-access.js";
import { retryWhileBusy, TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { recordProjectActivity } from "./tracker-project-serialize.js";
import { projectIdParam } from "./tracker-schemas.js";

export const trackerProjectWorkflowRouter = Router({ mergeParams: true });

const columnsOf = (columns: { id: number; title: string }[]) =>
	columns.map(({ id, title }) => ({ id, title }));

/**
 * Every card of the project on the source column, Subtasks (in their Task's
 * project) and deleted cards included. No version, time or activity changes.
 */
async function moveProjectCards(
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
	from: number,
	to: number,
) {
	await trx
		.updateTable("cards")
		.set({ column_id: to })
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "=", from)
		.where((eb) =>
			eb.or([
				eb.and([eb("parent_id", "is", null), eb("project_id", "=", projectId)]),
				eb(
					"parent_id",
					"in",
					eb
						.selectFrom("cards as task")
						.select("task.id")
						.where("task.workspace_id", "=", workspaceId)
						.where("task.project_id", "=", projectId),
				),
			]),
		)
		.execute();
}

async function customize(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		role: string;
		projectId: number;
	},
) {
	const { workspaceId, actor, role, projectId } = input;
	// Exclusive: every card write holds a share of this lock until it commits.
	await lockWorkspaceMutation(trx, workspaceId);
	const access = await checkProjectManager(
		trx,
		workspaceId,
		actor.id,
		role,
		projectId,
	);
	if (access !== "ok") return { kind: access };
	const current = await getHumanColumns(trx, workspaceId, projectId);
	const own = await trx
		.selectFrom("columns")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("retired_at", "is", null)
		.executeTakeFirst();
	if (own) {
		return { kind: "customized" as const, columns: columnsOf(current) };
	}
	if (current.length === 0) return { kind: "no_columns" as const };

	const copies: { id: number; title: string }[] = [];
	// In position order; a missing Backlog or Done stays missing.
	for (const source of current) {
		const { id: from, ...fields } = source;
		const copy = await trx
			.insertInto("columns")
			.values({
				...fields,
				workspace_id: workspaceId,
				project_id: projectId,
			})
			.returning(["id", "title"])
			.executeTakeFirstOrThrow();
		await moveProjectCards(trx, workspaceId, projectId, from, copy.id);
		copies.push(copy);
	}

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
		{ payload: { projectId, name, columns: "customized" } },
	);
	return { kind: "ok" as const, columns: copies };
}

trackerProjectWorkflowRouter.post(
	"/tracker/projects/:id/workflow",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;
		const projectId = parseWith(projectIdParam, req.params.id);
		if (!projectId.ok) return sendValidationError(res, projectId.body);

		const result = await retryWhileBusy(() =>
			db.transaction().execute((trx) =>
				customize(trx, {
					workspaceId,
					actor,
					role,
					projectId: projectId.data,
				}),
			),
		);
		switch (result.kind) {
			case "busy":
				return res.status(409).json(TASKS_BUSY);
			case "not_found":
				return res.status(404).json({ error: "Not found" });
			case "forbidden":
				return res.status(403).json(manageRefusal("customize its columns"));
			case "customized":
				return res.status(409).json({
					error: "This project already has its own columns.",
					code: "workflow_customized",
					columns: result.columns,
				});
			case "no_columns":
				return res.status(409).json({
					error: "This workspace has no columns to copy.",
					code: "no_workspace_columns",
				});
		}
		await publishEvent(workspaceId, { type: "tracker.project.updated", actor });
		res.status(201).json({ columns: result.columns });
	},
);
