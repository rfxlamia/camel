import type { DBExecutor } from "../../db/kysely.js";
import {
	type CardAttachmentResponse,
	mapAttachmentResponse,
} from "../board/index.js";

export type CommentAuthor = {
	id: number;
	username: string | null;
	displayName: string;
};

export type CommentResponse = {
	id: number;
	cardId: number;
	body: string;
	/** null when the author's account was deleted. */
	author: CommentAuthor | null;
	/** The comment's images, in the order chosen; deleted ones are left out. */
	attachments: CardAttachmentResponse[];
	createdAt: string;
};

function commentQuery(dbExec: DBExecutor, workspaceId: number) {
	return dbExec
		.selectFrom("card_comments as cc")
		.leftJoin("users as u", "u.id", "cc.author_id")
		.select([
			"cc.id",
			"cc.card_id",
			"cc.body",
			"cc.attachment_ids",
			"cc.created_at",
			"u.id as author_id",
			"u.username as author_username",
			"u.display_name as author_display_name",
		])
		.where("cc.workspace_id", "=", workspaceId);
}

type CommentRow = Awaited<
	ReturnType<ReturnType<typeof commentQuery>["executeTakeFirstOrThrow"]>
>;

/** Attachment rows for the comments' ids, keyed by `${cardId}:${id}`. */
async function loadCommentAttachments(
	dbExec: DBExecutor,
	workspaceId: number,
	rows: CommentRow[],
): Promise<Map<string, CardAttachmentResponse>> {
	const byKey = new Map<string, CardAttachmentResponse>();
	const ids = [...new Set(rows.flatMap((r) => r.attachment_ids ?? []))];
	if (ids.length === 0) return byKey;
	const cardIds = [...new Set(rows.map((r) => r.card_id))];
	const found = await dbExec
		.selectFrom("attachments as a")
		.innerJoin("cards as c", "c.id", "a.card_id")
		.select(["a.id", "a.card_id", "a.mime_type", "a.created_at"])
		.where("c.workspace_id", "=", workspaceId)
		.where("a.id", "in", ids)
		.where("a.card_id", "in", cardIds)
		.execute();
	for (const a of found) {
		byKey.set(
			`${a.card_id}:${a.id}`,
			mapAttachmentResponse(a, { workspaceId, cardId: a.card_id }),
		);
	}
	return byKey;
}

async function serializeAll(
	dbExec: DBExecutor,
	workspaceId: number,
	rows: CommentRow[],
): Promise<CommentResponse[]> {
	const attachments = await loadCommentAttachments(dbExec, workspaceId, rows);
	return rows.map((row) => {
		const created = row.created_at as Date | string;
		return {
			id: row.id,
			cardId: row.card_id,
			body: row.body,
			author:
				row.author_id == null
					? null
					: {
							id: row.author_id,
							username: row.author_username ?? null,
							displayName: row.author_display_name ?? "",
						},
			attachments: (row.attachment_ids ?? []).flatMap((id) => {
				const found = attachments.get(`${row.card_id}:${id}`);
				return found ? [found] : [];
			}),
			createdAt: typeof created === "string" ? created : created.toISOString(),
		};
	});
}

export async function listComments(
	dbExec: DBExecutor,
	workspaceId: number,
	cardId: number,
): Promise<CommentResponse[]> {
	const rows = await commentQuery(dbExec, workspaceId)
		.where("cc.card_id", "=", cardId)
		.orderBy("cc.created_at")
		.orderBy("cc.id")
		.execute();
	return serializeAll(dbExec, workspaceId, rows);
}

/** True when every id is a live attachment of this card. */
async function attachmentsBelongToCard(
	dbExec: DBExecutor,
	cardId: number,
	ids: number[],
): Promise<boolean> {
	if (ids.length === 0) return true;
	const found = await dbExec
		.selectFrom("attachments")
		.select("id")
		.where("card_id", "=", cardId)
		.where("id", "in", ids)
		.execute();
	return found.length === ids.length;
}

export async function createComment(
	dbExec: DBExecutor,
	input: {
		workspaceId: number;
		cardId: number;
		authorId: number;
		body: string;
		attachmentIds: number[];
	},
): Promise<CommentResponse | { invalidAttachments: true }> {
	if (
		!(await attachmentsBelongToCard(dbExec, input.cardId, input.attachmentIds))
	) {
		return { invalidAttachments: true };
	}
	const inserted = await dbExec
		.insertInto("card_comments")
		.values({
			workspace_id: input.workspaceId,
			card_id: input.cardId,
			author_id: input.authorId,
			body: input.body,
			attachment_ids: input.attachmentIds,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	const row = await commentQuery(dbExec, input.workspaceId)
		.where("cc.id", "=", inserted.id)
		.executeTakeFirstOrThrow();
	const [comment] = await serializeAll(dbExec, input.workspaceId, [row]);
	return comment;
}
