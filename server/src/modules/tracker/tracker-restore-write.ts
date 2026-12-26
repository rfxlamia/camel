// #557: the writes of a restore. The same rows come back; nothing is copied.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { positionBetween } from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import { addCardAssignee } from "../../lib/card-assignees.js";
import { recordEpicActivity } from "../../lib/epic-state.js";
import { recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { recordDependencyChange } from "../../lib/work-item-dependencies.js";
import type { Names } from "./tracker-convert-read.js";
import { type Converted, permit } from "./tracker-convert-write.js";
import { endOfBucketPosition } from "./tracker-item-create-queries.js";
import type { Restored, RestorePlan } from "./tracker-restore-plan.js";

async function restoredPosition(
	trx: DBTransaction,
	columnId: number,
	card: Restored["card"],
	/** Where a card of this type before this one found its place taken. */
	taken: Set<string>,
) {
	const row = await trx
		.selectFrom("cards")
		.select([
			sql<number | null>`max(position)`.as("last"),
			sql<boolean | null>`bool_or(position = ${card.position})`.as("taken"),
		])
		.where("column_id", "=", columnId)
		.where("deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	// Earlier members of this restore group are already live in the transaction.
	// They come in order, so the ones after a taken place follow to the end.
	if (columnId === card.column_id) {
		const place = `${columnId} ${card.item_type}`;
		if (!row.taken && !taken.has(place)) return undefined;
		taken.add(place);
	}
	return positionBetween(row.last, null);
}

async function writeCard(
	trx: DBTransaction,
	workspaceId: number,
	entry: Restored,
	taken: Set<string>,
) {
	const { card, type, columnId, projectId, phaseId } = entry;
	const converted = type !== card.item_type;
	await trx
		.updateTable("cards")
		.set({
			deleted_at: null,
			// Only what changes, so that nothing else sets off a trigger.
			...(converted && { item_type: type, parent_id: entry.parentId }),
			...(projectId !== card.project_id && { project_id: projectId }),
			...(entry.epicId !== card.epic_id && { epic_id: entry.epicId }),
			...(phaseId !== card.phase_id && { phase_id: phaseId }),
			...(entry.statusId !== card.status_id && { status_id: entry.statusId }),
			...(columnId !== null && {
				...(columnId !== card.column_id && { column_id: columnId }),
				position: await restoredPosition(trx, columnId, card, taken),
			}),
			...(entry.sprint && {
				sprint_id: entry.sprint.id,
				sprint_position: entry.sprint.position,
			}),
			// A card without a column is ranked in its List bucket.
			...(columnId === null &&
				converted && {
					plan_position: await endOfBucketPosition(
						trx,
						workspaceId,
						projectId,
						phaseId,
					),
				}),
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", card.id)
		.execute();
}

async function record(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	names: Names,
	{ card, type, columnId, projectId }: Restored,
) {
	const details = {
		changed: ["restore"],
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
				key: names.key(card),
				title: card.title,
				projectId: projectId!,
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

export async function writeRestore(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		names: Names;
		plan: RestorePlan;
	},
): Promise<Converted[]> {
	const { workspaceId, actor, names, plan } = input;
	await setSprintLogActor(trx, actor);
	await permit(
		trx,
		plan.restored
			.filter(({ card, type }) => type !== card.item_type)
			.map(({ card }) => card.id),
	);
	const changed: Converted[] = [];
	const taken = new Set<string>();
	for (const entry of plan.restored) {
		const { card, assigneeId, columnId } = entry;
		await writeCard(trx, workspaceId, entry, taken);
		const assigned =
			assigneeId !== null && (await addCardAssignee(trx, card.id, assigneeId))
				? { assigneeId, cardTitle: card.title }
				: undefined;
		changed.push({
			id: card.id,
			placed: columnId !== null,
			joined: true,
			number: card.key_number,
			parentId: entry.parentId,
			assigned,
		});
	}
	await permit(trx, []);
	// Deleting marked them; the inbox can open the card again.
	await trx
		.updateTable("notifications")
		.set({ source_deleted: false })
		.where(
			"card_id",
			"in",
			plan.restored.map(({ card }) => card.id),
		)
		.execute();
	// Before the entries, so that a removed link reads as part of the restore.
	for (const link of plan.unlink) {
		await trx
			.deleteFrom("tracker_dependencies")
			.where("predecessor_id", "=", link.predecessorId)
			.where("successor_id", "=", link.successorId)
			.execute();
		await recordDependencyChange(
			trx,
			"tracker_dependency_removed",
			{ actor, workspaceId, projectId: link.projectId },
			link,
		);
	}
	for (const entry of plan.restored) {
		await record(trx, actor, workspaceId, names, entry);
	}
	return changed;
}
