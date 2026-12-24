// #475: an Epic's state. Only a member changes it, and Done must be earned.
import type { AuthUser } from "../auth.js";
import type { DBExecutor, DBTransaction } from "../db/kysely.js";
import { recordActivity } from "./helpers.js";

export const EPIC_STATES = [
	"planned",
	"in_progress",
	"done",
	"canceled",
] as const;
export type EpicState = (typeof EPIC_STATES)[number];

/** Epics use the workspace's status slots; both slots before work are Planned. */
export function epicState(slot: string | null): EpicState {
	return slot === "in_progress" || slot === "done" || slot === "canceled"
		? slot
		: "planned";
}

/** The workspace's status for a slot; every workspace has one per slot. */
export async function statusIdOfSlot(
	trx: DBExecutor,
	workspaceId: number,
	slot: "backlog" | "in_progress" | "done" | "canceled",
): Promise<number> {
	const status = await trx
		.selectFrom("tracker_vocabularies")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.where("slot", "=", slot)
		.executeTakeFirstOrThrow();
	return status.id;
}

export function statusIdForEpicState(
	trx: DBExecutor,
	workspaceId: number,
	state: EpicState,
): Promise<number> {
	return statusIdOfSlot(
		trx,
		workspaceId,
		state === "planned" ? "backlog" : state,
	);
}

export async function recordEpicActivity(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	eventType: "tracker_epic_created" | "tracker_epic_updated",
	epic: { id: number; key: string; title: string; projectId: number },
	details: Record<string, unknown> = {},
): Promise<void> {
	await recordActivity(trx, actor, workspaceId, eventType, {
		cardId: epic.id,
		payload: {
			title: epic.title,
			key: epic.key,
			projectId: epic.projectId,
			...details,
		},
	});
}
