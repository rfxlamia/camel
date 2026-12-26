// Deleting a project and keeping its work: the live Tasks stay in the workspace
// without a project, its Epics go to Trash with it.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { formatKey } from "../../core/tracker-key.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import type { MappingCard } from "../../lib/column-mapping.js";
import { recordActivity } from "../../lib/helpers.js";
import {
	applyColumnMapping,
	type MappedMoves,
	NO_MOVES,
} from "../board/index.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import { linksOfLiveTasks } from "./tracker-project-deletion-read.js";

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

/**
 * An Epic cannot outlive its project. Its Tasks let go of it first; those in
 * Trash keep it, for when the project comes back (#564).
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
		.where("deleted_at", "is", null)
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
		.where("deleted_at", "is", null)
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

/** The project is already marked as deleted. */
export async function releaseWork(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		projectId: number;
		moves: MappingCard[];
		confirmed?: ConfirmedAncestors;
	},
) {
	const { workspaceId, actor, projectId, moves } = input;
	const { cards, releasedTriples } = await loadProjectCards(
		trx,
		workspaceId,
		projectId,
	);
	// They may next join different projects, so none of their links may stay.
	await trx
		.deleteFrom("tracker_dependencies as d")
		.where(linksOfLiveTasks(projectId))
		.execute();
	await deleteProjectEpics(trx, actor, workspaceId, projectId);
	await releaseColumnLessRows(trx, workspaceId, projectId);
	const cardIds = await releaseBoardCards(
		trx,
		actor,
		workspaceId,
		projectId,
		cards,
	);
	// After the release: the cards now use the workspace's workflow.
	const mapped: MappedMoves =
		moves.length === 0
			? NO_MOVES
			: await applyColumnMapping(trx, {
					workspaceId,
					actor,
					cards: moves,
					confirmed: input.confirmed,
					confirmation: "covered",
				});
	return { triples: releasedTriples, cardIds, mapped };
}
