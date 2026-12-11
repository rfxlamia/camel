import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CardComment } from "../comments";
import type { AddCardDetailCloseReason } from "./AddCardDetailPopoverShell";
import type { CardCommentPreview } from "./boardTypes";
import { CommentPreviewFace } from "./CardCommentPreviewFace";
import { CardCommentRow, type CommentPopoverKind } from "./CardCommentRow";
import { mergeCommentPreviews, previewFromComment } from "./commentPreview";

export { CommentPreviewFace, UNKNOWN_AUTHOR } from "./CardCommentPreviewFace";

const listClass =
	"-mr-3 -ml-3.5 mt-2 space-y-2 border-neutral-200 border-t pt-2 pr-3 pl-3.5 focus:outline-none";

/**
 * A card's newest comments, oldest first, under a divider at the bottom of
 * the card. Nothing renders when the card has no comments. Always visible
 * and seen all over the board, so nothing here animates.
 *
 * With `interactive`, each comment opens in full and has a Reply button. A
 * reply shows on the card at once, before the board refresh that the
 * server's comment.created event triggers brings it back; the comment count
 * chip catches up with that refresh.
 */
export function CardCommentPreviews({
	cardId,
	comments,
	interactive = false,
}: {
	cardId: number;
	comments: CardCommentPreview[] | undefined;
	interactive?: boolean;
}) {
	const listRef = useRef<HTMLOListElement>(null);
	const [posted, setPosted] = useState<CardCommentPreview[]>([]);
	const [open, setOpen] = useState<{
		id: number;
		kind: CommentPopoverKind;
	} | null>(null);
	// Where focus goes after the next render: a row's trigger, or the list.
	const focusNext = useRef<{
		id: number;
		kind: CommentPopoverKind;
	} | null>(null);
	const boardKey = (comments ?? []).map((c) => c.id).join(",");
	// A posted reply the board has brought back is the board's to show now.
	useEffect(() => {
		const fromBoard = new Set(boardKey.split(",").map(Number));
		setPosted((prev) =>
			prev.some((p) => fromBoard.has(p.id))
				? prev.filter((p) => !fromBoard.has(p.id))
				: prev,
		);
	}, [boardKey]);
	const shown = mergeCommentPreviews(comments ?? [], posted);
	const shownKey = shown.map((c) => c.id).join(",");

	useLayoutEffect(() => {
		const ids = new Set(shownKey.split(",").map(Number));
		// A refresh pushed out the row whose popover was open.
		if (open && !ids.has(open.id)) {
			setOpen(null);
			listRef.current?.focus();
		}
		const target = focusNext.current;
		if (!target) return;
		focusNext.current = null;
		const trigger = listRef.current?.querySelector<HTMLElement>(
			`[data-comment-id="${target.id}"] [data-comment-trigger="${target.kind}"]`,
		);
		(trigger ?? listRef.current)?.focus();
	}, [shownKey, open]);

	if (shown.length === 0) return null;

	if (!interactive) {
		return (
			<ol aria-label="Latest comments" className={listClass}>
				{shown.map((comment) => (
					<li key={comment.id} className="flex items-start gap-2">
						<CommentPreviewFace comment={comment} />
					</li>
				))}
			</ol>
		);
	}

	const close =
		(comment: CardCommentPreview) => (reason: AddCardDetailCloseReason) => {
			if (open?.id !== comment.id) return;
			if (reason !== "outside") {
				focusNext.current = { id: comment.id, kind: open.kind };
			}
			setOpen(null);
		};

	const onPosted = (created: CardComment) => {
		const preview = previewFromComment(created);
		setPosted((prev) => [
			// Drop the ones the board already brought back.
			...prev.filter((p) => !comments?.some((c) => c.id === p.id)),
			preview,
		]);
		focusNext.current = { id: preview.id, kind: "reply" };
		setOpen(null);
	};

	return (
		<ol
			ref={listRef}
			aria-label="Latest comments"
			tabIndex={-1}
			className={listClass}
		>
			{shown.map((comment) => (
				<li key={comment.id} data-comment-id={comment.id}>
					<CardCommentRow
						cardId={cardId}
						comment={comment}
						open={open?.id === comment.id ? open.kind : null}
						onOpen={(kind) => setOpen({ id: comment.id, kind })}
						onClose={close(comment)}
						onPosted={onPosted}
					/>
				</li>
			))}
		</ol>
	);
}
