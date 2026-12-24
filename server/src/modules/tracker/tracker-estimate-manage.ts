// #410: what a manager does to a whole estimate: divide it equally among the
// assignees, or switch a Task between its assignees and its Subtasks.
import { type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import {
	type EstimateActor,
	type EstimateItem,
	type ItemEstimate,
	loadEstimate,
	lockEstimateItem,
	type TimeSource,
} from "./tracker-estimate-store.js";
import {
	type EstimateWriteRefusal,
	type EstimateWriteResult,
	storePart,
} from "./tracker-estimate-write.js";
import { recordItemUpdate } from "./tracker-item-changed.js";

/** `token` is the one of the estimate whose preview was confirmed. */
type Confirmed = { keyNumber: number; token: string };

/** Locks the item for a manager who confirmed a preview that still holds. */
async function lockConfirmed(
	trx: DBTransaction,
	actor: EstimateActor,
	{ keyNumber, token }: Confirmed,
	refuse: (item: EstimateItem) => EstimateWriteRefusal | null = () => null,
): Promise<
	| { kind: "ok"; item: EstimateItem; before: ItemEstimate }
	| EstimateWriteRefusal
> {
	const locked = await lockEstimateItem(trx, actor, keyNumber);
	if (locked.kind !== "ok") return locked;
	const { item } = locked;
	if (!item.canManage) return { kind: "forbidden" };
	const refusal = refuse(item);
	if (refusal) return refusal;
	const before = await loadEstimate(trx, actor.workspaceId, item);
	if (before.token !== token) {
		return { kind: "refused", code: "estimate_changed" };
	}
	return { kind: "ok", item, before };
}

/** Equal parts of `total`; minutes left over go one each to the first ones. */
function equalParts(total: number, count: number): number[] {
	const each = Math.floor(total / count);
	return Array.from({ length: count }, (_, i) =>
		i < total % count ? each + 1 : each,
	);
}

async function divideInTransaction(
	trx: DBTransaction,
	actor: EstimateActor,
	input: Confirmed & { minutes: number },
): Promise<EstimateWriteResult> {
	const locked = await lockConfirmed(trx, actor, input);
	if (locked.kind !== "ok") return locked;
	const { item, before } = locked;
	if (item.source === "subtasks") {
		return { kind: "refused", code: "adds_up_subtasks" };
	}
	if (before.people.length === 0) {
		return {
			kind: "invalid",
			error: "Assign someone to the task before dividing its time.",
		};
	}
	const shares = equalParts(input.minutes, before.people.length);
	const parts = before.people
		.map(({ id, displayName, minutes }, i) => ({
			userId: id,
			name: displayName,
			from: minutes,
			to: shares[i],
		}))
		.filter(({ from, to }) => from !== to);
	if (parts.length === 0) {
		return { kind: "ok", item, estimate: before, changed: false };
	}
	for (const { userId, to } of parts) await storePart(trx, item.id, userId, to);
	await recordItemUpdate(trx, actor.user, actor.workspaceId, item, {
		changed: ["estimate"],
		estimate: { divided: input.minutes, parts },
	});
	const estimate = await loadEstimate(trx, actor.workspaceId, item);
	return { kind: "ok", item, estimate, changed: true };
}

async function switchInTransaction(
	trx: DBTransaction,
	actor: EstimateActor,
	input: Confirmed & { source: TimeSource },
): Promise<EstimateWriteResult> {
	const locked = await lockConfirmed(trx, actor, input, ({ parent }) =>
		parent
			? {
					kind: "invalid",
					error: "A Subtask always counts its assignees' estimates.",
				}
			: null,
	);
	if (locked.kind !== "ok") return locked;
	const { item, before } = locked;
	const { source } = input;
	if (source === item.source) {
		return { kind: "ok", item, estimate: before, changed: false };
	}
	await trx
		.updateTable("cards")
		.set({ time_source: source })
		.where("id", "=", item.id)
		.execute();
	// Both figures are the ones the manager confirmed.
	await recordItemUpdate(trx, actor.user, actor.workspaceId, item, {
		changed: ["estimate"],
		estimate: {
			source,
			from: before.sources[item.source],
			to: before.sources[source],
		},
	});
	const switched = { ...item, source };
	const estimate = await loadEstimate(trx, actor.workspaceId, switched);
	return { kind: "ok", item: switched, estimate, changed: true };
}

export const divideEstimate = (
	actor: EstimateActor,
	input: Confirmed & { minutes: number },
) =>
	retryWhileBusy(() =>
		db.transaction().execute((trx) => divideInTransaction(trx, actor, input)),
	);

export const switchSource = (
	actor: EstimateActor,
	input: Confirmed & { source: TimeSource },
) =>
	retryWhileBusy(() =>
		db.transaction().execute((trx) => switchInTransaction(trx, actor, input)),
	);
