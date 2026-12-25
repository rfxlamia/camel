import type { Transaction } from "kysely";
import { applyBoardCardStatusChange } from "../../core/board-card-status-change.js";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import type { DB } from "../../db/types.js";
import { domainBus, EVENTS } from "../../events.js";
import { logger } from "../../lib/logger.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { publishEvent } from "../../realtime.js";
import type { Connection } from "./issue-connections.js";
import { createIssueCard, lockIssue } from "./issue-opened.js";
import type { GithubIssue } from "./issue-payload.js";
import type { GithubWebhookContext } from "./webhook-route.js";

/** `done` = a done column; `backlog` = a backlog-role column (#284). */
export type IssueCardSlot = "done" | "backlog";

async function linkedCard(
	trx: Transaction<DB>,
	connectionId: number,
	issueNumber: number,
) {
	return trx
		.selectFrom("github_issue_cards as l")
		.innerJoin("cards as c", "c.id", "l.card_id")
		.innerJoin("columns as col", "col.id", "c.column_id")
		.select(["c.id", "c.key_number", "col.is_done"])
		.where("l.connection_id", "=", connectionId)
		.where("l.issue_number", "=", issueNumber)
		.where("c.deleted_at", "is", null)
		.executeTakeFirst();
}

/**
 * Closed → done column; reopened → backlog-role column. With no backlog-role
 * column the move is unmappable and skipped (logged), so the card stays put.
 */
export async function moveIssueCard(
	trx: Transaction<DB>,
	connection: Connection,
	issue: GithubIssue,
	slot: IssueCardSlot,
	context: GithubWebhookContext,
): Promise<void> {
	const { connectionId, workspaceId, actor } = connection;
	await lockIssue(trx, connectionId, issue.number);
	let card = await linkedCard(trx, connectionId, issue.number);
	// GitHub may deliver the close before the open: create the card first, but
	// only for issues opened after the repo was connected.
	if (
		!card &&
		issue.createdAt != null &&
		issue.createdAt >= connection.connectedAt
	) {
		await createIssueCard(trx, connection, issue, context);
		card = await linkedCard(trx, connectionId, issue.number);
	}
	// A deleted card stays deleted. Already on the right side: leave hand-placed cards and repeats alone.
	if (!card || card.is_done === (slot === "done")) return;
	const status = await trx
		.selectFrom("tracker_vocabularies")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.where("slot", "=", slot)
		.executeTakeFirst();
	if (!status) {
		logger.warn({ workspaceId, slot }, "github issue move skipped: no status");
		return;
	}
	// Project deletion locks the workspace before its cards. Not earlier: creating
	// the card takes the exclusive lock, and upgrading a shared one can deadlock.
	await shareWorkspaceLock(trx, workspaceId);
	const result = await applyBoardCardStatusChange(trx, {
		workspaceId,
		actor,
		cardId: card.id,
		targetStatusId: status.id,
		enforceWip: false,
	});
	if (result.kind !== "ok") {
		logger.warn(
			{ workspaceId, issue: issue.number, result: result.kind },
			"github issue move skipped",
		);
		return;
	}
	const key =
		card.key_number == null
			? null
			: formatKey(derivePrefix(connection.workspaceName), card.key_number);
	context.afterCommit(async () => {
		await publishEvent(workspaceId, {
			type: result.moved ? "card.moved" : "card.updated",
			actor,
			cardId: card.id,
			payload: key == null ? {} : { key },
		});
		if (result.addedSignableAssignee != null) {
			domainBus.emit(EVENTS.CARD_ASSIGNED, {
				type: EVENTS.CARD_ASSIGNED,
				workspaceId,
				actorId: actor.id,
				payload: {
					cardId: card.id,
					assigneeId: result.addedSignableAssignee,
					cardTitle: result.cardTitle,
					actorDisplayName: actor.displayName,
				},
			});
		}
	});
}
