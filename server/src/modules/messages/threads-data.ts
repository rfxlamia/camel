import { type ExpressionBuilder, sql } from "kysely";
import { formatCardKey } from "../../core/tracker-key.js";
import type { DBExecutor } from "../../db/kysely.js";
import type { DB } from "../../db/types.js";
import { isArchivedWork } from "../../lib/archived-projects.js";
import { COMMENT_NOTIFICATION_TYPES } from "../notifications/index.js";
import { threadExcerpt } from "./threads-format.js";
import type { ThreadsQuery } from "./threads-schemas.js";

export type ThreadAuthor = {
	id: number;
	username: string | null;
	displayName: string;
};

export type ThreadSummary = {
	cardId: number;
	key: string | null;
	title: string;
	status: string | null;
	commentCount: number;
	/** The viewer has an unread comment notification for this card. */
	unread: boolean;
	/** The viewer was @mentioned on this card at least once. */
	mentioned: boolean;
	lastComment: {
		id: number;
		excerpt: string;
		createdAt: string;
		author: ThreadAuthor | null;
	};
};

export type ThreadPage = {
	threads: ThreadSummary[];
	nextCursor: number | null;
};

/**
 * Board cards with comments, newest conversation first.
 *
 * Ordering uses the latest comment id: `card_comments.id` is SERIAL and
 * `created_at` defaults to now(), so a higher id is a later comment. The
 * cursor is that id, which is unique per thread.
 *
 * `unread` and `mentioned` come from the viewer's comment notifications, so
 * they only cover people those notifications target (mentioned users, earlier
 * commenters and assignees).
 *
 * The grouped subquery scans the workspace's comments on live board cards;
 * `idx_card_comments_card_created` does not lead with workspace_id, which is
 * fine at current scale.
 */
export async function listThreads(
	dbExec: DBExecutor,
	workspaceId: number,
	userId: number,
	query: ThreadsQuery,
	cardId?: number,
): Promise<ThreadPage> {
	let latest = dbExec
		.selectFrom("card_comments as cc")
		.innerJoin("cards as lc_card", "lc_card.id", "cc.card_id")
		.select([
			"cc.card_id",
			sql<number>`max(cc.id)`.as("last_id"),
			sql<number>`count(*)::int`.as("comment_count"),
		])
		.where("cc.workspace_id", "=", workspaceId)
		.where("lc_card.workspace_id", "=", workspaceId)
		.where("lc_card.column_id", "is not", null)
		.where("lc_card.deleted_at", "is", null)
		.groupBy("cc.card_id");
	// A thread opened by its card stays open while its project is archived.
	latest =
		cardId === undefined
			? latest.where(sql<boolean>`NOT ${isArchivedWork("lc_card")}`)
			: latest.where("cc.card_id", "=", cardId);
	if (query.cursor !== undefined)
		latest = latest.having(sql`max(cc.id)`, "<", query.cursor);

	const notificationFor = (
		eb: ExpressionBuilder<DB & { c: DB["cards"] }, "c">,
		types: readonly string[],
		unreadOnly: boolean,
	) => {
		let q = eb
			.selectFrom("notifications as n")
			.select(sql`1`.as("one"))
			.where("n.user_id", "=", userId)
			.where("n.workspace_id", "=", workspaceId)
			.whereRef("n.card_id", "=", "c.id")
			.where("n.type", "in", types)
			.where("n.source_deleted", "=", false);
		if (unreadOnly) q = q.where("n.read_at", "is", null);
		return eb.exists(q);
	};
	const mentionedPredicate = (
		eb: ExpressionBuilder<DB & { c: DB["cards"] }, "c">,
	) => notificationFor(eb, ["mentioned"], false);
	const unreadPredicate = (
		eb: ExpressionBuilder<DB & { c: DB["cards"] }, "c">,
	) => notificationFor(eb, COMMENT_NOTIFICATION_TYPES, true);

	let filteredQuery = dbExec
		.selectFrom(latest.as("latest"))
		.innerJoin("cards as c", "c.id", "latest.card_id")
		.innerJoin("card_comments as last", "last.id", "latest.last_id")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.leftJoin("users as u", "u.id", "last.author_id")
		.leftJoin("tracker_vocabularies as st", (join) =>
			join
				.onRef("st.id", "=", "c.status_id")
				.on("st.kind", "=", "status")
				.on("st.workspace_id", "=", workspaceId),
		)
		.leftJoin("columns as col", (join) =>
			join
				.onRef("col.id", "=", "c.column_id")
				.on("col.workspace_id", "=", workspaceId),
		)
		.select((eb) => [
			"c.id as card_id",
			"c.title",
			"c.key_number",
			"w.name as workspace_name",
			"latest.last_id",
			"latest.comment_count",
			"last.body",
			"last.created_at",
			"u.id as author_id",
			"u.username as author_username",
			"u.display_name as author_display_name",
			eb.fn.coalesce("st.name", "col.title").as("status"),
			unreadPredicate(eb).as("unread"),
			mentionedPredicate(eb).as("mentioned"),
		])
		.where("c.workspace_id", "=", workspaceId);
	if (query.filter === "mentions")
		filteredQuery = filteredQuery.where(mentionedPredicate);
	if (query.filter === "unread")
		filteredQuery = filteredQuery.where(unreadPredicate);
	const rows = await filteredQuery
		.orderBy("latest.last_id", "desc")
		.limit(query.limit + 1)
		.execute();

	const page = rows.slice(0, query.limit);
	return {
		threads: page.map(mapThreadRow),
		nextCursor:
			rows.length > query.limit && page.length > 0
				? Number(page[page.length - 1]!.last_id)
				: null,
	};
}

function mapThreadRow(row: {
	card_id: number;
	workspace_name: string;
	key_number: number | null;
	title: string;
	status: string | null;
	comment_count: number;
	unread: number | boolean;
	mentioned: number | boolean;
	last_id: number;
	body: string;
	created_at: Date;
	author_id: number | null;
	author_username: string | null;
	author_display_name: string | null;
}): ThreadSummary {
	return {
		cardId: row.card_id,
		key: formatCardKey(row.workspace_name, row.key_number),
		title: row.title,
		status: row.status ?? null,
		commentCount: Number(row.comment_count),
		unread: Boolean(row.unread),
		mentioned: Boolean(row.mentioned),
		lastComment: {
			id: Number(row.last_id),
			excerpt: threadExcerpt(row.body),
			createdAt: new Date(row.created_at).toISOString(),
			author:
				row.author_id == null
					? null
					: {
							id: row.author_id,
							username: row.author_username,
							displayName: row.author_display_name ?? "",
						},
		},
	};
}

export async function getThread(
	dbExec: DBExecutor,
	workspaceId: number,
	userId: number,
	cardId: number,
): Promise<ThreadSummary | null> {
	const page = await listThreads(
		dbExec,
		workspaceId,
		userId,
		{
			limit: 1,
			filter: "all",
		},
		cardId,
	);
	return page.threads[0] ?? null;
}
