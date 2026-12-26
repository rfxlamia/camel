// What a member's other views hear about cards a conversion or a deletion
// changed (#556, #557).
import type { AuthUser } from "../../auth.js";
import { domainBus, EVENTS } from "../../events.js";
import { publishEvent } from "../../realtime.js";
import { publishCardWorkspaceEvent } from "../board/index.js";
import type { Converted } from "./tracker-convert-write.js";
import type { Removed } from "./tracker-delete-write.js";

/** After the commit. A card without a column is a List item only. */
export async function announceChanged(
	workspaceId: number,
	actor: AuthUser,
	changed: Converted[],
	key: string,
) {
	const prefix = key.slice(0, key.lastIndexOf("-"));
	for (const { id, placed, joined, number, parentId, assigned } of changed) {
		const under = parentId === null ? {} : { parentId };
		await publishEvent(
			workspaceId,
			placed
				? {
						// The key lets a client that once dropped the card take it back.
						type: joined ? "card.created" : "card.updated",
						actor,
						cardId: id,
						payload: { key: `${prefix}-${number}`, ...under },
					}
				: {
						// A restored List item comes back to the List.
						type: joined ? "tracker.created" : "tracker.updated",
						actor,
						trackerItemId: id,
						payload: under,
					},
		);
		if (!assigned) continue;
		domainBus.emit(EVENTS.CARD_ASSIGNED, {
			type: EVENTS.CARD_ASSIGNED,
			workspaceId,
			actorId: actor.id,
			payload: {
				cardId: id,
				...assigned,
				actorDisplayName: actor.displayName,
			},
		});
	}
	await publishEvent(workspaceId, { type: "tracker.project.updated", actor });
}

/** After the commit: Tasks and Subtasks that went to Trash. */
export async function announceRemoved(
	workspaceId: number,
	actor: AuthUser,
	removed: Removed[],
) {
	for (const { id, placed, type, parentId, key } of removed) {
		if (type === "epic") continue;
		await (placed
			? publishCardWorkspaceEvent(workspaceId, {
					type: "card.deleted",
					actor,
					cardId: id,
				})
			: publishEvent(workspaceId, {
					type: "tracker.deleted",
					actor,
					trackerItemId: id,
					payload: { key, parentId },
				}));
	}
}
