// #556: the writes of a conversion. The database refuses a change of type or
// parent for every card this transaction has not listed (see `card_may_convert`).
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { POSITION_GAP } from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { removeTaskLinks } from "../../lib/work-item-dependencies.js";
import type { Card, ItemType } from "./tracker-convert-read.js";
import { endOfBucketPosition } from "./tracker-item-create-queries.js";

export type Change = {
	card: Card;
	type: ItemType;
	parentId: number | null;
	projectId: number | null;
	epicId: number | null;
	sprintId: number | null;
};

export type ConversionWrite = {
	workspaceId: number;
	actor: AuthUser;
	/** In the order they are written. */
	changes: Change[];
	/** Cards that lose every dependency, with their links as listed. */
	unlink: { card: Card; links: Parameters<typeof removeTaskLinks>[2] }[];
};

/** What a written card needs announced. */
export type Converted = { id: number; placed: boolean; number: number | null };

const permit = (trx: DBTransaction, ids: number[]) =>
	sql`SELECT set_config('camel.convert_cards', ${ids.join(",")}, true)`.execute(
		trx,
	);

async function endOfSprint(trx: DBTransaction, sprintId: number) {
	const row = await trx
		.selectFrom("cards")
		.select(sql<number | null>`max(sprint_position)`.as("last"))
		.where("sprint_id", "=", sprintId)
		.executeTakeFirst();
	return (row?.last ?? 0) + POSITION_GAP;
}

async function writeCard(
	trx: DBTransaction,
	workspaceId: number,
	change: Change,
) {
	const { card, type, parentId, projectId, epicId, sprintId } = change;
	const moved = card.sprint_id !== sprintId;
	// A card without a column is ranked in its List bucket; it gets a new one.
	const rank =
		card.column_id === null && card.deleted_at === null
			? await endOfBucketPosition(trx, workspaceId, projectId, null)
			: undefined;
	await trx
		.updateTable("cards")
		.set({
			item_type: type,
			parent_id: parentId,
			project_id: projectId,
			epic_id: epicId,
			// A Subtask and an Epic have neither; a new Task starts without a phase.
			phase_id: null,
			sprint_id: sprintId,
			...(moved && {
				sprint_position:
					sprintId === null ? null : await endOfSprint(trx, sprintId),
			}),
			...(type !== "task" && { time_source: "assignees" }),
			...(rank !== undefined && { plan_position: rank }),
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", card.id)
		.execute();
}

async function record(
	trx: DBTransaction,
	{ workspaceId, actor }: ConversionWrite,
	{ card, type }: Change,
) {
	const details = {
		changed: ["type"],
		fromType: card.item_type,
		toType: type,
	};
	if (card.column_id === null) {
		await recordTrackerItemActivity(
			trx,
			actor,
			workspaceId,
			"tracker_item_updated",
			{ cardId: card.id, payload: { title: card.title, ...details } },
		);
	} else {
		await recordActivity(trx, actor, workspaceId, "update", {
			cardId: card.id,
			payload: { cardTitle: card.title, ...details },
		});
	}
}

export async function writeConversion(
	trx: DBTransaction,
	write: ConversionWrite,
): Promise<Converted[]> {
	const { workspaceId, actor, changes } = write;
	await setSprintLogActor(trx, actor);
	for (const { card, links } of write.unlink) {
		if (card.project_id === null) continue;
		await removeTaskLinks(
			trx,
			{ actor, workspaceId, projectId: card.project_id, taskIds: [card.id] },
			links,
		);
	}
	await permit(
		trx,
		changes.map(({ card }) => card.id),
	);
	for (const change of changes) await writeCard(trx, workspaceId, change);
	await permit(trx, []);
	// Deleted cards change too, unseen.
	const live = changes.filter(({ card }) => card.deleted_at === null);
	for (const change of live) await record(trx, write, change);
	return live.map(({ card }) => ({
		id: card.id,
		placed: card.column_id !== null,
		number: card.key_number,
	}));
}
