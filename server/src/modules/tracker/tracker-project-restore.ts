// #564: `POST /trash/projects/:id/restore` brings a deleted project back with
// exactly what was deleted with it. Every member of the workspace may do it.
import { type Response, Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { allowArchivedWrites } from "../../lib/archived-projects.js";
import { previewToken } from "../../lib/project-move-read.js";
import { retryWhileBusy, TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { announceChanged } from "./tracker-announce.js";
import { group, namesOf } from "./tracker-convert-read.js";
import type { Converted } from "./tracker-convert-write.js";
import {
	isProjectNameTaken,
	PROJECT_NAME_TAKEN,
	recordProjectActivity,
} from "./tracker-project-serialize.js";
import { tokenOf } from "./tracker-restore.js";
import { planRestore, type RestorePlan } from "./tracker-restore-plan.js";
import { lockTrashed } from "./tracker-restore-read.js";
import { writeRestore } from "./tracker-restore-write.js";
import { nameField, trackerIdParam } from "./tracker-schemas.js";
import {
	projectWasPurged,
	selectTrashedProjects,
} from "./tracker-trash-read.js";

export const trackerProjectRestoreRouter = Router({ mergeParams: true });

const NOT_FOUND = { error: "Not found" };
const DELETED_FOR_GOOD = {
	error: "This project was deleted permanently and cannot be restored.",
};
const CONFIRM_MESSAGE = "confirm must be the token of a preview";
const body = z.strictObject({
	name: nameField.optional(),
	confirm: z
		.string({ error: CONFIRM_MESSAGE })
		.max(64, { error: CONFIRM_MESSAGE })
		.optional(),
});

type Input = {
	workspaceId: number;
	actor: AuthUser;
	projectId: number;
	name?: string;
	confirm?: string;
};

type Restored = {
	project: { id: number; name: string };
	/** A key of the workspace, for the events of the cards. */
	key: string;
	changed: Converted[];
	notes: string[];
};

/** Any other answer. Thrown, so that what was written before it rolls back. */
class NotRestored extends Error {
	constructor(
		readonly status: 400 | 404 | 409,
		readonly body: object,
	) {
		super("The project was not restored");
	}
}

/** Marks the project, its phases and its own columns as live again. */
async function reviveProject(trx: DBTransaction, id: number, name: string) {
	// An archived project comes back archived, and so refuses other writes.
	await allowArchivedWrites(trx);
	// One transaction deleted them with it: they share its time, as stored.
	const at = sql<Date>`(SELECT p.deleted_at FROM tracker_projects AS p
		WHERE p.id = ${id})`;
	await trx
		.updateTable("tracker_phases")
		.set({ deleted_at: null, updated_at: sql`now()` })
		.where("project_id", "=", id)
		.where("deleted_at", "=", at)
		.execute();
	await trx
		.updateTable("columns")
		.set({ retired_at: null })
		.where("project_id", "=", id)
		.where("retired_at", "=", at)
		.execute();
	await trx
		.updateTable("tracker_projects")
		.set({
			name,
			deleted_at: null,
			delete_group: null,
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", id)
		.execute();
}

async function restoreProject(
	trx: DBTransaction,
	input: Input,
): Promise<Restored> {
	const { workspaceId, actor, projectId, confirm } = input;
	await lockWorkspaceMutation(trx, workspaceId);
	const project = await selectTrashedProjects(trx, workspaceId)
		.select(["p.name", "p.archived_at", "p.delete_group"])
		.where("p.id", "=", projectId)
		.forUpdate("p")
		.executeTakeFirst();
	if (!project) {
		const purged = await projectWasPurged(trx, workspaceId, projectId);
		throw new NotRestored(404, purged ? DELETED_FOR_GOOD : NOT_FOUND);
	}
	const cards = await lockTrashed(trx, workspaceId)
		.where("c.delete_group", "=", project.delete_group)
		.execute();
	const purged = await trx
		.selectFrom("cards")
		.select("id")
		.where("delete_group", "=", project.delete_group)
		.where("purged_at", "is not", null)
		.limit(1)
		.executeTakeFirst();
	if (purged) throw new NotRestored(404, DELETED_FOR_GOOD);
	const name = input.name ?? project.name;
	await reviveProject(trx, projectId, name);

	const names = await namesOf(trx, workspaceId);
	const archived = project.archived_at !== null;
	let plan: RestorePlan | null = null;
	if (cards.length > 0) {
		const planned = await planRestore(trx, workspaceId, names, cards, {
			archived,
		});
		if (planned.kind === "invalid") {
			throw new NotRestored(400, { error: planned.error });
		}
		if (planned.kind === "refused") {
			const { error, code } = planned;
			throw new NotRestored(409, { error, code });
		}
		plan = planned;
	}
	const asks = plan !== null && plan.changes.length + plan.losses.length > 0;
	const token = previewToken({ projectId, cards: plan && tokenOf(plan) });
	if (confirm === undefined ? asks : confirm !== token) {
		throw new NotRestored(409, {
			error: "A restore needs a confirmation.",
			code: "restore",
			restore: {
				token,
				item: { key: "", title: name, type: "project" },
				groups: [
					...group("Changes", plan?.changes ?? []),
					...group("Not brought back", plan?.losses ?? []),
				],
			},
		});
	}
	const changed = plan
		? await writeRestore(trx, { workspaceId, actor, names, plan })
		: [];
	await recordProjectActivity(
		trx,
		actor,
		workspaceId,
		"tracker_project_restored",
		{
			payload: {
				projectId,
				name,
				...(name !== project.name && { fromName: project.name }),
			},
		},
	);
	return {
		project: { id: projectId, name },
		key: cards[0] ? names.key(cards[0]) : "",
		changed,
		notes: plan?.notes ?? [],
	};
}

async function run(input: Input, res: Response): Promise<Restored | null> {
	try {
		const result = await retryWhileBusy(() =>
			db.transaction().execute((trx) => restoreProject(trx, input)),
		);
		if (!("kind" in result)) return result;
		res.status(409).json(TASKS_BUSY);
	} catch (error) {
		if (error instanceof NotRestored) {
			res.status(error.status).json(error.body);
		} else if (isProjectNameTaken(error)) {
			res.status(409).json(PROJECT_NAME_TAKEN);
		} else {
			throw error;
		}
	}
	return null;
}

trackerProjectRestoreRouter.post(
	"/trash/projects/:id/restore",
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(
			trackerIdParam("invalid project id"),
			req.params.id,
		);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const parsed = parseWith(body, req.body ?? {});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const { workspaceId } = req.workspace!;
		const actor = req.user!;

		const restored = await run(
			{ ...parsed.data, workspaceId, actor, projectId: projectId.data },
			res,
		);
		if (!restored) return;
		const { project, key, changed, notes } = restored;
		await publishEvent(workspaceId, {
			type: "tracker.project.restored",
			actor,
		});
		if (changed.length > 0) {
			await announceChanged(workspaceId, actor, changed, key);
		}
		res.json({ project, count: changed.length, notes });
	},
);
