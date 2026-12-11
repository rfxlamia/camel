import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

/** Longest body a preview carries; the card clamps it to two lines anyway. */
export const COMMENT_PREVIEW_CHARS = 280;

export type CommentPreview = {
	id: number;
	/** The first COMMENT_PREVIEW_CHARS characters of the body. */
	body: string;
	/** True when the body was cut; the full comment comes from GET comments. */
	truncated: boolean;
	/**
	 * Images the comment points at. It can count an image deleted since, which
	 * only matters for the hint on the card: the comment popover loads the real
	 * list.
	 */
	imageCount: number;
	/** null when the author's account was deleted. */
	author: { id: number; username: string | null; displayName: string } | null;
	createdAt: string;
};

type PreviewRow = {
	card_id: number;
	id: number;
	body: string;
	truncated: boolean;
	image_count: number;
	author_id: number | null;
	author_username: string | null;
	author_display_name: string | null;
	created_at: Date | string;
};

/**
 * The newest `perCard` comments of each card, oldest first so a card reads
 * like the end of its thread. One query: a lateral top-N per card walks the
 * (card_id, created_at, id) index backwards instead of sorting every comment.
 */
export async function loadRecentCommentsForCards(
	dbExec: DBExecutor,
	workspaceId: number,
	cardIds: number[],
	perCard = 2,
): Promise<Map<number, CommentPreview[]>> {
	const byCard = new Map<number, CommentPreview[]>();
	if (cardIds.length === 0) return byCard;

	const { rows } = await sql<PreviewRow>`
		SELECT t.card_id, c.id, c.body, c.truncated, c.image_count,
		       u.id AS author_id, u.username AS author_username,
		       u.display_name AS author_display_name, c.created_at
		FROM unnest(${cardIds}::int[]) AS t(card_id)
		CROSS JOIN LATERAL (
			SELECT cc.id,
			       left(cc.body, ${COMMENT_PREVIEW_CHARS}) AS body,
			       char_length(cc.body) > ${COMMENT_PREVIEW_CHARS} AS truncated,
			       cardinality(cc.attachment_ids) AS image_count,
			       cc.author_id, cc.created_at
			FROM card_comments cc
			WHERE cc.card_id = t.card_id AND cc.workspace_id = ${workspaceId}
			ORDER BY cc.created_at DESC, cc.id DESC
			LIMIT ${perCard}
		) c
		LEFT JOIN users u ON u.id = c.author_id
		ORDER BY t.card_id, c.created_at ASC, c.id ASC
	`.execute(dbExec);

	for (const row of rows) {
		const created = row.created_at;
		const preview: CommentPreview = {
			id: row.id,
			body: row.body,
			truncated: row.truncated,
			imageCount: Number(row.image_count ?? 0),
			author:
				row.author_id == null
					? null
					: {
							id: row.author_id,
							username: row.author_username ?? null,
							displayName: row.author_display_name ?? "",
						},
			createdAt: typeof created === "string" ? created : created.toISOString(),
		};
		const list = byCard.get(row.card_id);
		if (list) list.push(preview);
		else byCard.set(row.card_id, [preview]);
	}
	return byCard;
}
