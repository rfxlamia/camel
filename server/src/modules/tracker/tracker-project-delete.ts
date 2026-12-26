import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { formatKey } from "../../core/tracker-key.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import { recordActivity } from "../../lib/helpers.js";
import { ReopenRefused } from "../../lib/reopen-ancestor.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import {
	applyColumnMapping,
	type MappedMoves,
	NO_MOVES,
} from "../board/index.js";
import { checkCanEditSettings } from "../settings/index.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import {
	type DeletionChoices,
	planColumnMoves,
	retireProjectColumns,
} from "./tracker-project-delete-columns.js";
import { recordProjectActivity } from "./tracker-project-serialize.js";
import { hasRunningSprint } from "./tracker-sprint-rows.js";

/**
 * Live Tasks in the project. Column-less rows are Tracker items and feed
 * the released triples; rows with a column are board cards.
 */
async function loadProjectCards(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
) {
	const rows = await trx
		.selectFrom("cards")
		.select(["id", "title", "column_id", "project_id", "phase_id"])
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("item_type", "=", "task")
		.where("deleted_at", "is", null)
		.orderBy("id")
		.execute();

	return {
		cards: rows.filter((row) => row.column_id !== null),
		releasedTriples: rows
			.filter((row) => row.column_id === null)
			.map((row) => ({
				itemId: row.id,
				projectId: row.project_id!,
				phaseId: row.phase_id,
			})),
	};
}

/** Locks the live project row; `undefined` when it does not exist. */
async function lockLiveProject(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
) {
	return trx
		.selectFrom("tracker_projects")
		.select(["id"])
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.forUpdate()
		.executeTakeFirst();
}

async function softDeleteProjectAndPhases(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
): Promise<void> {
	await trx
		.updateTable("tracker_projects")
		.set({ deleted_at: sql`now()`, updated_at: sql`now()` })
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

/**
 * An Epic cannot outlive its project. Its Tasks let go of it first, already
 * deleted ones too, so none keeps pointing at another project's Epic.
 */
async function deleteProjectEpics(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	projectId: number,
): Promise<void> {
	await trx
		.updateTable("cards")
		.set({ epic_id: null })
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("epic_id", "is not", null)
		.execute();
	const epics = await trx
		.updateTable("cards")
		.set({
			deleted_at: sql`now()`,
			updated_at: sql`now()`,
			version: sql`version + 1`,
		})
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("item_type", "=", "epic")
		.where("deleted_at", "is", null)
		.returning(["id", "title", "key_number"])
		.execute();
	if (epics.length === 0) return;
	const prefix = (await workspacePrefix(trx, workspaceId))!;
	for (const epic of epics) {
		await recordActivity(trx, actor, workspaceId, "tracker_epic_deleted", {
			cardId: epic.id,
			payload: {
				title: epic.title,
				key: formatKey(prefix, epic.key_number!),
				projectId,
			},
		});
	}
}

/** Column-less Tracker items: cleared without a version bump. */
async function releaseColumnLessRows(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
): Promise<void> {
	await trx
		.updateTable("cards")
		.set({ project_id: null, phase_id: null })
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("item_type", "=", "task")
		.where("project_id", "=", projectId)
		.execute();
}

type ReleasableCard = { id: number; title: string; phase_id: number | null };

/** Board cards: version bump plus one "update" event per card. */
async function releaseBoardCards(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	projectId: number,
	cards: ReleasableCard[],
): Promise<number[]> {
	const releasedCardIds: number[] = [];
	if (cards.length > 0) {
		const updatedCards = await trx
			.updateTable("cards")
			.set({
				project_id: null,
				phase_id: null,
				version: sql`version + 1`,
			})
			.where("project_id", "=", projectId)
			.where("workspace_id", "=", workspaceId)
			.where("column_id", "is not", null)
			.where("deleted_at", "is", null)
			.returning(["id"])
			.execute();
		releasedCardIds.push(...updatedCards.map((card) => card.id));
	}

	for (const card of cards) {
		const changed = ["project"];
		if (card.phase_id != null) changed.push("phase");
		await recordActivity(trx, actor, workspaceId, "update", {
			cardId: card.id,
			payload: { cardTitle: card.title, changed },
		});
	}
	return releasedCardIds;
}

export async function deleteProjectTransaction(
	workspaceId: number,
	actor: AuthUser,
	role: string,
	projectId: number,
	choices: DeletionChoices & { reopenAncestors?: ConfirmedAncestors } = {},
) {
	try {
		return await db
			.transaction()
			.execute((trx) =>
				deleteProject(trx, workspaceId, actor, role, projectId, choices),
			);
	} catch (error) {
		// Thrown so that the deletion rolls back with the columns.
		if (!(error instanceof ReopenRefused)) throw error;
		return { kind: "refused" as const, body: error.body };
	}
}

async function deleteProject(
	trx: DBTransaction,
	workspaceId: number,
	actor: AuthUser,
	role: string,
	projectId: number,
	choices: DeletionChoices & { reopenAncestors?: ConfirmedAncestors },
) {
	await lockWorkspaceMutation(trx, workspaceId);

	const project = await lockLiveProject(trx, workspaceId, projectId);
	if (!project) {
		return { kind: "not_found" as const };
	}
	if (!checkCanEditSettings(role).allowed) {
		return { kind: "forbidden" as const };
	}
	if (await hasRunningSprint(trx, projectId)) {
		return { kind: "sprint_running" as const };
	}

	// Before any write, so that a preview or a bad choice keeps everything.
	const plan = await planColumnMoves(trx, workspaceId, projectId, choices);
	if (plan.kind !== "cards") return plan;

	const { cards, releasedTriples } = await loadProjectCards(
		trx,
		workspaceId,
		projectId,
	);

	await softDeleteProjectAndPhases(trx, workspaceId, projectId);
	// Its tasks may next join different projects, so no link may survive.
	await trx
		.deleteFrom("tracker_dependencies")
		.where("project_id", "=", projectId)
		.execute();
	await deleteProjectEpics(trx, actor, workspaceId, projectId);
	await releaseColumnLessRows(trx, workspaceId, projectId);
	const releasedCardIds = await releaseBoardCards(
		trx,
		actor,
		workspaceId,
		projectId,
		cards,
	);

	// After the release: the cards now use the workspace's workflow.
	const mapped: MappedMoves =
		plan.cards.length === 0
			? NO_MOVES
			: await applyColumnMapping(trx, {
					workspaceId,
					actor,
					cards: plan.cards,
					confirmed: choices.reopenAncestors,
					confirmation: "covered",
				});
	if (plan.customized) {
		await retireProjectColumns(trx, workspaceId, projectId);
	}

	await recordProjectActivity(
		trx,
		actor,
		workspaceId,
		"tracker_project_deleted",
		{
			payload: { projectId, released: releasedTriples },
		},
	);

	return { kind: "ok" as const, releasedCardIds, mapped };
}
