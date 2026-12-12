import type { Transaction } from "kysely";
import { sql } from "kysely";
import { allocateCardIdentity } from "../../core/allocate-card-identity.js";
import { firstNonDoneColumnId } from "../../core/column-status-map.js";
import { POSITION_GAP } from "../../core/position.js";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import type { DB } from "../../db/types.js";
import { getHumanColumns, recordActivity } from "../../lib/helpers.js";
import { logger } from "../../lib/logger.js";
import { publishEvent } from "../../realtime.js";
import type { Connection } from "./issue-connections.js";
import { buildIssueCardText, type GithubIssue } from "./issue-payload.js";
import type { GithubWebhookContext } from "./webhook-route.js";

/**
 * Serialises deliveries for one issue of one connection: GitHub sends them
 * concurrently and unordered, so a `closed` must not miss an `opened` that is
 * still in flight (#269). Released when the transaction or savepoint ends.
 */
export async function lockIssue(
	trx: Transaction<DB>,
	connectionId: number,
	issueNumber: number,
): Promise<void> {
	await sql`select pg_advisory_xact_lock(${connectionId}::int, ${issueNumber}::int)`.execute(
		trx,
	);
}

export async function createIssueCard(
	trx: Transaction<DB>,
	connection: Connection,
	issue: GithubIssue,
	context: GithubWebhookContext,
): Promise<void> {
	const { connectionId, workspaceId, actor } = connection;
	await lockIssue(trx, connectionId, issue.number);
	const linked = await trx
		.selectFrom("github_issue_cards")
		.select("card_id")
		.where("connection_id", "=", connectionId)
		.where("issue_number", "=", issue.number)
		.executeTakeFirst();
	if (linked) return;
	const columnId = firstNonDoneColumnId(
		await getHumanColumns(trx, workspaceId),
	);
	if (columnId === undefined) {
		logger.warn(
			{ workspaceId, issue: issue.number },
			"github issue skipped: no open column",
		);
		return;
	}
	const text = buildIssueCardText(issue);
	const identity = await allocateCardIdentity(trx, { workspaceId, columnId });
	const { id: cardId } = await trx
		.insertInto("cards")
		.values({
			column_id: columnId,
			title: text.title,
			description: text.description,
			position: sql<number>`COALESCE((SELECT MAX(position) FROM cards WHERE column_id = ${columnId} AND workspace_id = ${workspaceId} AND deleted_at IS NULL), 0) + ${POSITION_GAP}`,
			workspace_id: workspaceId,
			key_number: identity.keyNumber,
			status_id: identity.statusId,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	await trx
		.insertInto("github_issue_cards")
		.values({
			connection_id: connectionId,
			issue_number: issue.number,
			card_id: cardId,
		})
		.execute();
	await recordActivity(trx, actor, workspaceId, "create", {
		cardId,
		toColumnId: columnId,
		payload: {
			cardTitle: text.title,
			source: "github",
			issueNumber: issue.number,
		},
	});
	const key = formatKey(
		derivePrefix(connection.workspaceName),
		identity.keyNumber,
	);
	context.afterCommit(() =>
		publishEvent(workspaceId, {
			type: "card.created",
			actor,
			cardId,
			payload: { key },
		}),
	);
}
