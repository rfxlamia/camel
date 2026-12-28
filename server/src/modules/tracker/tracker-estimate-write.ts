// #410: saves what one assignee estimates. The card keeps its version, so two
// assignees who each save their own part never conflict.
import { sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import {
	type EstimateActor,
	type EstimateItem,
	type EstimateRefusal,
	type ItemEstimate,
	loadEstimate,
	lockEstimateItem,
} from "./tracker-estimate-store.js";
import { recordItemUpdate } from "./tracker-item-changed.js";

export type EstimateWriteRefusal =
	| EstimateRefusal
	| { kind: "forbidden" }
	| { kind: "refused"; code: "adds_up_subtasks" | "estimate_changed" }
	| { kind: "invalid"; error: string };

export type EstimateWriteResult =
	| EstimateWriteRefusal
	| {
			kind: "ok";
			item: EstimateItem;
			estimate: ItemEstimate;
			changed: boolean;
	  };

type PartInput = {
	keyNumber: number;
	userId: number;
	/** Null clears the part. */
	minutes: number | null;
	/** The value the person saw, so that an old view is refused. */
	from: number | null;
};

/** Stores a part; one that becomes known answers the request for it. */
export async function storePart(
	trx: DBTransaction,
	cardId: number,
	userId: number,
	minutes: number | null,
): Promise<void> {
	if (minutes === null) {
		await trx
			.deleteFrom("card_time_estimates")
			.where("card_id", "=", cardId)
			.where("user_id", "=", userId)
			.execute();
		return;
	}
	await trx
		.insertInto("card_time_estimates")
		.values({ card_id: cardId, user_id: userId, minutes })
		.onConflict((oc) =>
			oc.columns(["card_id", "user_id"]).doUpdateSet({ minutes }),
		)
		.execute();
	await trx
		.updateTable("card_estimate_requests")
		.set({ answered_at: sql`now()` })
		.where("card_id", "=", cardId)
		.where("user_id", "=", userId)
		.where("answered_at", "is", null)
		.execute();
}

export async function saveInTransaction(
	trx: DBTransaction,
	actor: EstimateActor,
	{ keyNumber, userId, minutes, from }: PartInput,
): Promise<EstimateWriteResult> {
	const { workspaceId, user } = actor;
	const locked = await lockEstimateItem(trx, actor, keyNumber);
	if (locked.kind !== "ok") return locked;
	const { item } = locked;
	if (userId !== user.id && !item.canManage) return { kind: "forbidden" };
	if (item.source === "subtasks") {
		return { kind: "refused", code: "adds_up_subtasks" };
	}
	const before = await loadEstimate(trx, workspaceId, item);
	const person = before.people.find(({ id }) => id === userId);
	if (!person) {
		return {
			kind: "invalid",
			error: "Assign this person to the task before estimating their time.",
		};
	}
	if (person.minutes !== from) {
		return { kind: "refused", code: "estimate_changed" };
	}
	if (minutes === from) {
		return { kind: "ok", item, estimate: before, changed: false };
	}

	await storePart(trx, item.id, userId, minutes);
	await recordItemUpdate(trx, user, workspaceId, item, {
		changed: ["estimate"],
		estimate: { userId, name: person.displayName, from, to: minutes },
	});
	const estimate = await loadEstimate(trx, workspaceId, item);
	return { kind: "ok", item, estimate, changed: true };
}

export const savePart = (actor: EstimateActor, input: PartInput) =>
	retryWhileBusy(() =>
		db.transaction().execute((trx) => saveInTransaction(trx, actor, input)),
	);
