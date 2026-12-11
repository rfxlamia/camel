import type { CardComment } from "../comments";
import type { CardCommentPreview } from "./boardTypes";

/** Same cut as the server's board previews. */
export const COMMENT_PREVIEW_CHARS = 280;

/** How many comments a card shows. */
export const CARD_COMMENTS_SHOWN = 2;

/** A comment just posted from the card, shaped like the board's previews. */
export function previewFromComment(comment: CardComment): CardCommentPreview {
	const chars = Array.from(comment.body);
	const truncated = chars.length > COMMENT_PREVIEW_CHARS;
	return {
		id: comment.id,
		body: truncated
			? chars.slice(0, COMMENT_PREVIEW_CHARS).join("")
			: comment.body,
		truncated,
		imageCount: comment.attachments.length,
		author: comment.author,
		createdAt: comment.createdAt,
	};
}

const byTime = (a: CardCommentPreview, b: CardCommentPreview) =>
	Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id;

/**
 * The comments a card shows: the board's previews plus the ones posted from
 * this card that the board has not brought back yet, newest
 * CARD_COMMENTS_SHOWN, oldest first.
 */
export function mergeCommentPreviews(
	fromBoard: CardCommentPreview[],
	posted: CardCommentPreview[],
): CardCommentPreview[] {
	const known = new Set(fromBoard.map((c) => c.id));
	return [...fromBoard, ...posted.filter((c) => !known.has(c.id))]
		.sort(byTime)
		.slice(-CARD_COMMENTS_SHOWN);
}
