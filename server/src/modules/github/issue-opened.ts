import type { Transaction } from "kysely";
import { sql } from "kysely";
import { type AuthUser, toUser } from "../../auth.js";
import { allocateCardIdentity } from "../../core/allocate-card-identity.js";
import { firstNonDoneColumnId } from "../../core/column-status-map.js";
import { POSITION_GAP } from "../../core/position.js";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import type { DB } from "../../db/types.js";
import { getHumanColumns, recordActivity } from "../../lib/helpers.js";
import { logger } from "../../lib/logger.js";
import { publishEvent } from "../../realtime.js";
import {
	buildIssueCardText,
	type GithubIssue,
	parseIssuesPayload,
} from "./issue-payload.js";
import type {
	GithubWebhookContext,
	GithubWebhookHandler,
} from "./webhook-route.js";

type Connection = {
	connectionId: number;
	workspaceId: number;
	workspaceName: string;
	actor: AuthUser;
};

async function connectionsForRepo(
	trx: Transaction<DB>,
	repoId: number,
): Promise<Connection[]> {
	const rows = await trx
		.selectFrom("github_repo_connections as c")
		.innerJoin("users as u", "u.id", "c.connected_by")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.select([
			"c.id as connection_id",
			"c.workspace_id",
			"w.name as workspace_name",
			"u.id as user_id",
			"u.username",
			"u.display_name",
		])
		.where("c.repo_id", "=", String(repoId))
		.execute();
	return rows.map((row) => ({
		connectionId: row.connection_id,
		workspaceId: row.workspace_id,
		workspaceName: row.workspace_name,
		actor: toUser({
			id: row.user_id,
			username: row.username,
			display_name: row.display_name,
		}),
	}));
}

async function createIssueCard(
	trx: Transaction<DB>,
	connection: Connection,
	issue: GithubIssue,
	context: GithubWebhookContext,
): Promise<void> {
	const { connectionId, workspaceId, actor } = connection;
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

/** `issues` webhook: `opened` creates one card per connected workspace. */
export const handleIssuesEvent: GithubWebhookHandler = async (
	trx,
	payload,
	context,
) => {
	const parsed = parseIssuesPayload(payload);
	if (!parsed || parsed.action !== "opened") return;
	for (const connection of await connectionsForRepo(trx, parsed.repositoryId)) {
		await createIssueCard(trx, connection, parsed.issue, context);
	}
};
