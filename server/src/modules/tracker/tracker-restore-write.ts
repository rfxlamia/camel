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

async function restorePositions(
	trx: DBTransaction,
	workspaceId: number,
	entries: Restored[],
) {
	const columns = new Map<number, { last: number | null; used: Set<number> }>();
	const buckets = new Map<string, number>();
	const bucket = (e: Restored) => `${e.projectId}:${e.phaseId}`;
	for (const e of entries) {
		if (e.columnId !== null)
			columns.set(e.columnId, { last: null, used: new Set() });
		else if (e.type !== e.card.item_type && !buckets.has(bucket(e))) {
			buckets.set(
				bucket(e),
				await endOfBucketPosition(trx, workspaceId, e.projectId, e.phaseId),
			);
		}
	}
	if (columns.size) {
		const rows = await trx
			.selectFrom("cards")
			.select(["column_id", "position"])
			.where(sql<boolean>`column_id=ANY(${[...columns.keys()]}::int[])`)
			.where("deleted_at", "is", null)
			.execute();
		for (const row of rows) {
			const state = columns.get(row.column_id!)!;
			state.used.add(row.position);
			state.last = Math.max(state.last ?? row.position, row.position);
		}
	}
	const taken = new Set<string>();
	return (entry: Restored) => {
		const { card, columnId } = entry;
		if (columnId === null) {
			const key = bucket(entry);
			const next = buckets.get(key);
			if (next === undefined) return {};
			const converted = entry.type !== card.item_type;
			const position = converted ? next : card.plan_position;
			if (position !== null)
				buckets.set(key, Math.max(next, positionBetween(position, null)));
			return converted ? { plan_position: next } : {};
		}
		const state = columns.get(columnId)!;
		const key = `${columnId} ${card.item_type}`;
		const own = columnId === card.column_id;
		const keep = own && !state.used.has(card.position) && !taken.has(key);
		if (own && !keep) taken.add(key);
		const position = keep ? card.position : positionBetween(state.last, null);
		state.used.add(position);
		state.last = Math.max(state.last ?? position, position);
		return keep ? {} : { position };
	};
}

async function writeCard(
	trx: DBTransaction,
	entry: Restored,
	positions: Awaited<ReturnType<typeof restorePositions>>,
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
			}),
			...(entry.sprint && {
				sprint_id: entry.sprint.id,
				sprint_position: entry.sprint.position,
			}),
			...positions(entry),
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
	const positions = await restorePositions(trx, workspaceId, plan.restored);
	for (const entry of plan.restored) {
		const { card, assigneeId, columnId } = entry;
		await writeCard(trx, entry, positions);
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
