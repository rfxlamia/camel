// #476: live events for the ancestors a confirmed change reopened.
import type { AuthUser } from "../auth.js";
import { domainBus, EVENTS } from "../events.js";
import { publishEvent } from "../realtime.js";
import type { ReopenedAncestor } from "./ancestor-reopening.js";
import { logger } from "./logger.js";

async function publishOne(
	workspaceId: number,
	actor: AuthUser,
	ancestor: ReopenedAncestor,
): Promise<void> {
	if (ancestor.type === "epic") {
		await publishEvent(workspaceId, { type: "tracker.project.updated", actor });
		return;
	}
	if (!ancestor.placed) {
		await publishEvent(workspaceId, {
			type: "tracker.updated",
			actor,
			trackerItemId: ancestor.id,
		});
		return;
	}
	await publishEvent(workspaceId, {
		type: ancestor.moved ? "card.moved" : "card.updated",
		actor,
		cardId: ancestor.id,
		payload: { key: ancestor.key },
	});
	if (ancestor.addedSignableAssignee === undefined) return;
	domainBus.emit(EVENTS.CARD_ASSIGNED, {
		type: EVENTS.CARD_ASSIGNED,
		workspaceId,
		actorId: actor.id,
		payload: {
			cardId: ancestor.id,
			assigneeId: ancestor.addedSignableAssignee,
			cardTitle: ancestor.title,
			actorDisplayName: actor.displayName,
		},
	});
}

/** Call after the commit. It never throws, because the change is stored. */
export async function publishReopenedAncestors(
	workspaceId: number,
	actor: AuthUser,
	reopened: ReopenedAncestor[],
): Promise<void> {
	for (const ancestor of reopened) {
		try {
			await publishOne(workspaceId, actor, ancestor);
		} catch (err) {
			logger.error({ err }, "Failed to publish a reopened ancestor");
		}
	}
}
