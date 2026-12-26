import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import { mapCards } from "../../lib/column-mapping.js";
import { ReopenRefused } from "../../lib/reopen-ancestor.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import { type MappedMoves, NO_MOVES } from "../board/index.js";
import { checkCanEditSettings } from "../settings/index.js";
import type { Removed } from "./tracker-delete-write.js";
import {
	type DeletionChoices,
	retireProjectColumns,
} from "./tracker-project-delete-columns.js";
import { releaseWork } from "./tracker-project-delete-release.js";
import { trashProjectWork } from "./tracker-project-delete-trash.js";
import {
	type ProjectDeletionPreview,
	readProjectDeletion,
} from "./tracker-project-deletion-read.js";
import { recordProjectActivity } from "./tracker-project-serialize.js";
import { hasRunningSprint } from "./tracker-sprint-rows.js";

/** Locks the live project row; `undefined` when it does not exist. */
async function lockLiveProject(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
) {
	return trx
		.selectFrom("tracker_projects")
		.select(["id", "archived_at", "time_estimates_enabled"])
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.forUpdate()
		.executeTakeFirst();
}

/**
 * First of all writes: cards deleted after it share its group, and what an
 * archived project holds may change from here on.
 */
async function softDeleteProjectAndPhases(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
): Promise<void> {
	await trx
		.updateTable("tracker_projects")
		.set({
			deleted_at: sql`now()`,
			updated_at: sql`now()`,
			delete_group: sql`set_config('camel.delete_group',
				gen_random_uuid()::text, true)::uuid`,
		})
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.execute();

	await trx
		.updateTable("tracker_phases")
		.set({ deleted_at: sql`now()`, updated_at: sql`now()` })
		.where("project_id", "=", projectId)
		.where("deleted_at", "is", null)
		.execute();
}

export type ProjectDeletionChoices = DeletionChoices & {
	/** Without it the work is kept, as before #564. */
	work?: "keep" | "trash";
	reopenAncestors?: ConfirmedAncestors;
};

type Input = {
	workspaceId: number;
	actor: AuthUser;
	role: string;
	projectId: number;
	choices: ProjectDeletionChoices;
};

type Outcome =
	| { kind: "not_found" | "forbidden" | "sprint_running" | "agent_board" }
	| { kind: "preview"; preview: ProjectDeletionPreview }
	| { kind: "bad_columns"; error: string }
	| { kind: "refused"; body: object }
	| {
			kind: "ok";
			releasedCardIds: number[];
			mapped: MappedMoves;
			removed: Removed[];
	  };

export async function deleteProjectTransaction(
	input: Input,
): Promise<Outcome | { kind: "busy" }> {
	try {
		return await retryWhileBusy(() =>
			db.transaction().execute((trx) => deleteProject(trx, input)),
		);
	} catch (error) {
		// Thrown so that the deletion rolls back with the columns.
		if (!(error instanceof ReopenRefused)) throw error;
		return { kind: "refused", body: error.body };
	}
}

async function deleteProject(
	trx: DBTransaction,
	{ workspaceId, actor, role, projectId, choices }: Input,
): Promise<Outcome> {
	await lockWorkspaceMutation(trx, workspaceId);

	const project = await lockLiveProject(trx, workspaceId, projectId);
	if (!project) return { kind: "not_found" };
	if (!checkCanEditSettings(role).allowed) return { kind: "forbidden" };
	if (await hasRunningSprint(trx, projectId)) return { kind: "sprint_running" };

	// Before any write, so that a preview or a bad choice keeps everything.
	const { preview, columnReturn, names } = await readProjectDeletion(
		trx,
		workspaceId,
		project,
	);
	const { work, confirm } = choices;
	const asks = work !== undefined || preview.columns !== undefined;
	if (confirm === undefined ? asks : confirm !== preview.token) {
		return { kind: "preview", preview };
	}

	let released: Awaited<ReturnType<typeof releaseWork>> | null = null;
	let removed: Removed[] = [];
	if (work === "trash") {
		if (preview.trashBlocked) return { kind: "agent_board" };
		await softDeleteProjectAndPhases(trx, workspaceId, projectId);
		removed = await trashProjectWork(trx, {
			workspaceId,
			actor,
			names,
			projectId,
		});
	} else {
		const moves = columnReturn
			? mapCards(columnReturn.mapping, choices.moveColumns)
			: { cards: [] };
		if ("error" in moves) return { kind: "bad_columns", error: moves.error };
		await softDeleteProjectAndPhases(trx, workspaceId, projectId);
		released = await releaseWork(trx, {
			workspaceId,
			actor,
			projectId,
			moves: moves.cards,
			confirmed: choices.reopenAncestors,
		});
	}
	if (columnReturn) await retireProjectColumns(trx, workspaceId, projectId);

	await recordProjectActivity(
		trx,
		actor,
		workspaceId,
		"tracker_project_deleted",
		{
			payload: {
				projectId,
				released: released?.triples ?? [],
				work: work ?? "keep",
			},
		},
	);
	return {
		kind: "ok",
		releasedCardIds: released?.cardIds ?? [],
		mapped: released?.mapped ?? NO_MOVES,
		removed,
	};
}
