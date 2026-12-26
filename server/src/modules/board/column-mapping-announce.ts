// #472 (R0): tells open pages about the cards a column mapping moved. Call after
// the commit.
import type { AuthUser } from "../../auth.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { emitCardAssigned, publishCardWorkspaceEvent } from "./card-events.js";
import type { MappedMoves } from "./column-mapping-apply.js";

export async function announceMappedMoves(
	workspaceId: number,
	actor: AuthUser,
	{ moved, reopened }: MappedMoves,
) {
	await publishReopenedAncestors(workspaceId, actor, reopened);
	for (const card of moved) {
		await publishCardWorkspaceEvent(workspaceId, {
			type: "card.moved",
			actor,
			cardId: card.cardId,
			extraPayload: card.rebalanced ? { rebalanced: true } : undefined,
		});
		if (card.addedAssignee !== null) {
			emitCardAssigned(
				workspaceId,
				actor.id,
				card.cardId,
				card.title,
				actor.displayName,
				card.addedAssignee,
			);
		}
	}
}
