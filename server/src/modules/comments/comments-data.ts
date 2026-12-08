import type { DBExecutor } from "../../db/kysely.js";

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
	attachments: never[];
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

function serialize(row: CommentRow): CommentResponse {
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
		attachments: [],
		createdAt: typeof created === "string" ? created : created.toISOString(),
	};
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
	return rows.map(serialize);
}

export async function createComment(
	dbExec: DBExecutor,
	input: {
		workspaceId: number;
		cardId: number;
		authorId: number;
		body: string;
	},
): Promise<CommentResponse> {
	const inserted = await dbExec
		.insertInto("card_comments")
		.values({
			workspace_id: input.workspaceId,
			card_id: input.cardId,
			author_id: input.authorId,
			body: input.body,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	const row = await commentQuery(dbExec, input.workspaceId)
		.where("cc.id", "=", inserted.id)
		.executeTakeFirstOrThrow();
	return serialize(row);
}
