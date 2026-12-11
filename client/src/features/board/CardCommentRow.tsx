import { Reply } from "lucide-react";
import { useRef } from "react";
import type { CardComment } from "../comments";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import type { CardCommentPreview } from "./boardTypes";
import { CommentPreviewFace, UNKNOWN_AUTHOR } from "./CardCommentPreviewFace";
import { CardCommentFull, CardCommentReply } from "./CardCommentReply";
import { CardInlineEditFrame } from "./CardInlineEditFrame";

export type CommentPopoverKind = "read" | "reply";

/**
 * One comment on a card you can act on: the comment itself opens it in full,
 * Reply (always visible, since hover belongs to the Open details row) opens
 * a composer. Which popover is open lives in the list, so it survives this
 * row leaving when a reply pushes it out.
 */
export function CardCommentRow({
	cardId,
	comment,
	open,
	onOpen,
	onClose,
	onPosted,
}: {
	cardId: number;
	comment: CardCommentPreview;
	open: CommentPopoverKind | null;
	onOpen: (kind: CommentPopoverKind) => void;
	onClose: (reason: AddCardDetailCloseReason) => void;
	onPosted: (comment: CardComment) => void;
}) {
	const readRef = useRef<HTMLButtonElement>(null);
	const replyRef = useRef<HTMLButtonElement>(null);
	const name = comment.author?.displayName || UNKNOWN_AUTHOR;

	return (
		<CardInlineEditFrame className="flex w-full min-w-0 items-start gap-1">
			<button
				ref={readRef}
				type="button"
				data-comment-trigger="read"
				aria-label={`Comment by ${name}`}
				aria-haspopup="dialog"
				aria-expanded={open === "read"}
				onClick={() => onOpen("read")}
				className="-ml-1 flex min-w-0 flex-1 cursor-pointer rounded-sm px-1 py-0.5 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-primary-600"
			>
				<CommentPreviewFace comment={comment} />
			</button>
			<button
				ref={replyRef}
				type="button"
				data-comment-trigger="reply"
				aria-label={`Reply to ${name}`}
				aria-haspopup="dialog"
				aria-expanded={open === "reply"}
				onClick={() => onOpen("reply")}
				className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 text-neutral-600 text-xs transition-colors hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary-600 any-pointer-coarse:min-h-11"
			>
				<Reply size={12} aria-hidden />
				Reply
			</button>
			<AddCardDetailPopoverShell
				open={open === "read"}
				anchorRef={readRef}
				title="Comment"
				fallbackHeight={240}
				onClose={onClose}
				ignoreAnchorPointer
				showDone={false}
				autoFocusDialog
			>
				<CardCommentFull cardId={cardId} preview={comment} />
			</AddCardDetailPopoverShell>
			<AddCardDetailPopoverShell
				open={open === "reply"}
				anchorRef={replyRef}
				title="Reply"
				fallbackHeight={260}
				onClose={onClose}
				ignoreAnchorPointer
				showDone={false}
			>
				<CardCommentReply
					cardId={cardId}
					replyTo={comment}
					onPosted={onPosted}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
