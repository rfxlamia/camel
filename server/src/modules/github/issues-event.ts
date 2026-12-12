import { connectionsForRepo } from "./issue-connections.js";
import { createIssueCard } from "./issue-opened.js";
import { parseIssuesPayload } from "./issue-payload.js";
import { type IssueCardSlot, moveIssueCard } from "./issue-state.js";
import type { GithubWebhookHandler } from "./webhook-route.js";

const MOVE_SLOT: Partial<Record<string, IssueCardSlot>> = {
	closed: "done",
	reopened: "backlog",
};

/** `issues` webhook: opened creates a card, closed/reopened move it. */
export const handleIssuesEvent: GithubWebhookHandler = async (
	trx,
	payload,
	context,
) => {
	const parsed = parseIssuesPayload(payload);
	if (!parsed) return;
	const slot = MOVE_SLOT[parsed.action];
	if (parsed.action !== "opened" && !slot) return;
	for (const connection of await connectionsForRepo(trx, parsed.repositoryId)) {
		if (slot) {
			await moveIssueCard(trx, connection, parsed.issue, slot, context);
		} else {
			await createIssueCard(trx, connection, parsed.issue, context);
		}
	}
};
