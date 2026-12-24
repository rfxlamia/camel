import { sql, type Transaction } from "kysely";
import type { DB } from "../../db/types.js";
import { logger } from "../../lib/logger.js";
import { workItemRefusal } from "../../lib/work-item-refusal.js";
import { type Connection, connectionsForRepo } from "./issue-connections.js";
import { createIssueCard } from "./issue-opened.js";
import { parseIssuesPayload } from "./issue-payload.js";
import { type IssueCardSlot, moveIssueCard } from "./issue-state.js";
import type {
	AfterCommitCallback,
	GithubWebhookContext,
	GithubWebhookHandler,
} from "./webhook-route.js";

const MOVE_SLOT: Partial<Record<string, IssueCardSlot>> = {
	closed: "done",
	reopened: "backlog",
};

// Deadlock, serialization failure, lock or statement timeout: the whole
// delivery should fail so it can be redelivered, not one workspace skipped.
const RETRYABLE = new Set(["40P01", "40001", "55P03", "57014"]);

function pgCode(err: unknown): string | undefined {
	const code = (err as { code?: unknown } | null)?.code;
	return typeof code === "string" ? code : undefined;
}

/**
 * Runs one workspace's work in a savepoint, so a workspace that fails (say,
 * no status vocabulary) is logged and skipped instead of rolling back the
 * delivery for every other workspace connected to the repo (#269).
 */
async function forConnection(
	trx: Transaction<DB>,
	connection: Connection,
	context: GithubWebhookContext,
	work: (context: GithubWebhookContext) => Promise<void>,
): Promise<void> {
	const pending: AfterCommitCallback[] = [];
	await sql`savepoint github_issue_connection`.execute(trx);
	try {
		await work({ ...context, afterCommit: (fn) => pending.push(fn) });
	} catch (err) {
		const code = pgCode(err);
		if (code && RETRYABLE.has(code)) throw err;
		await sql`rollback to savepoint github_issue_connection`.execute(trx);
		const refusal = workItemRefusal(err);
		if (refusal) {
			logger.warn(
				{ workspaceId: connection.workspaceId, result: refusal.code },
				"github issue move skipped",
			);
			return;
		}
		logger.error(
			{
				err,
				workspaceId: connection.workspaceId,
				delivery: context.deliveryId,
			},
			"github issue sync failed for one workspace",
		);
		return;
	}
	await sql`release savepoint github_issue_connection`.execute(trx);
	for (const fn of pending) context.afterCommit(fn);
}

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
		await forConnection(trx, connection, context, (ctx) =>
			slot
				? moveIssueCard(trx, connection, parsed.issue, slot, ctx)
				: createIssueCard(trx, connection, parsed.issue, ctx),
		);
	}
};
