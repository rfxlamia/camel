// #556: the writes of a conversion. The database refuses a change of type or
// parent for every card this transaction has not listed (see `card_may_convert`).
import { type RawBuilder, sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { POSITION_GAP } from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import { addCardAssignee } from "../../lib/card-assignees.js";
import { recordEpicActivity } from "../../lib/epic-state.js";
import { recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { removeTaskLinks } from "../../lib/work-item-dependencies.js";
import type { Card, ItemType } from "./tracker-convert-read.js";
import { lastEpicPosition } from "./tracker-epic-order.js";
import { endOfBucketPosition } from "./tracker-item-create-queries.js";

export type Change = {
	card: Card;
	type: ItemType;
	parentId: number | null;
	projectId: number | null;
	epicId: number | null;
	phaseId: number | null;
	sprintId: number | null;
	/** Left out, the column, its position and the times stay. */
	columnId?: number | null;
	position?: RawBuilder<number>;
	statusId?: number;
	doneAt?: RawBuilder<Date> | null;
	completedAt?: null;
	/** Added with the column, when it names one. */
	assigneeId?: number | null;
	/** The card's key, for the activity of an Epic. */
	key?: string;
	/** What the activity says changed, when neither the type nor the Epic. */
	label?: "parent";
};

export type ConversionWrite = {
	workspaceId: number;
	actor: AuthUser;
	/** In the order they are written. */
	changes: Change[];
	/** Cards that lose every dependency, with their links as listed. */
	unlink: { card: Card; links: Parameters<typeof removeTaskLinks>[2] }[];
};

/** What a written card needs announced; `joined` came onto the board. */
export type Converted = {
	id: number;
	placed: boolean;
	joined: boolean;
	number: number | null;
	/** Set for a new Subtask: an open list of its Task takes it in. */
	parentId: number | null;
	/** Set when the column's assignee joined the card. */
	assigned?: { assigneeId: number; cardTitle: string };
};

const columnAfter = ({ card, columnId }: Change) =>
	columnId === undefined ? card.column_id : columnId;

/** Lets this transaction change the type of exactly these cards. */
export const permit = (trx: DBTransaction, ids: number[]) =>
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
	const { card, type, parentId, projectId, epicId, phaseId, sprintId } = change;
	const moved = card.sprint_id !== sprintId;
	// A card without a column is ranked in its List bucket; it gets a new one.
	const rank =
		columnAfter(change) === null &&
		card.deleted_at === null &&
		type !== card.item_type
			? await endOfBucketPosition(trx, workspaceId, projectId, phaseId)
			: undefined;
	await trx
		.updateTable("cards")
		.set({
			item_type: type,
			parent_id: parentId,
			project_id: projectId,
			epic_id: epicId,
			phase_id: phaseId,
			sprint_id: sprintId,
			...(moved && {
				sprint_position:
					sprintId === null ? null : await endOfSprint(trx, sprintId),
			}),
			// Only a Task has a place on Planning, also outside a sprint.
			...(type !== "task" && { sprint_position: null }),
			...(change.columnId !== undefined && { column_id: change.columnId }),
			...(change.position && { position: change.position }),
			...(change.statusId !== undefined && { status_id: change.statusId }),
			...(change.doneAt !== undefined && { done_at: change.doneAt }),
			...(change.completedAt !== undefined && { completed_at: null }),
			...(type !== "task" && { time_source: "assignees" }),
			// What only an Epic has (#633): an Epic that becomes a Task drops it,
			// a Task that becomes an Epic goes last in its project.
			...(type !== "epic" && {
				epic_position: null,
				completed_on: null,
				completion_reason: null,
			}),
			...(type === "epic" &&
				card.item_type !== "epic" &&
				projectId !== null && {
					epic_position: await lastEpicPosition(trx, workspaceId, projectId),
				}),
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
	change: Change,
) {
	const { card, type } = change;
	const columnId = columnAfter(change);
	const details = {
		changed: [change.label ?? (type === card.item_type ? "epic" : "type")],
		...(type !== card.item_type && {
			fromType: card.item_type,
			toType: type,
		}),
	};
	if (type === "epic") {
		await recordEpicActivity(
			trx,
			actor,
			workspaceId,
			"tracker_epic_updated",
			{
				id: card.id,
				key: change.key!,
				title: card.title,
				projectId: change.projectId!,
			},
			details,
		);
	} else if (columnId === null) {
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
			toColumnId: columnId,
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
	const assigned = new Map<number, Converted["assigned"]>();
	for (const change of changes) {
		await writeCard(trx, workspaceId, change);
		const { card, assigneeId } = change;
		if (
			assigneeId != null &&
			(await addCardAssignee(trx, card.id, assigneeId))
		) {
			assigned.set(card.id, { assigneeId, cardTitle: card.title });
		}
	}
	await permit(trx, []);
	// Deleted cards change too, unseen.
	const live = changes.filter(({ card }) => card.deleted_at === null);
	for (const change of live) await record(trx, write, change);
	return live.map((change) => ({
		id: change.card.id,
		placed: columnAfter(change) !== null,
		joined: change.card.column_id === null && columnAfter(change) !== null,
		number: change.card.key_number,
		parentId: change.parentId,
		assigned: assigned.get(change.card.id),
	}));
}
