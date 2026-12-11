import { Image as ImageIcon } from "lucide-react";
import { formatRelativeTime } from "../../shared/formatting";
import { UserAvatar } from "../../shared/UserAvatar";
import type { CardCommentPreview } from "./boardTypes";

/**
 * The body as the card shows it: "…" after a cut one, and "Image" for a
 * comment that is only images (the composer needs text today, so this is a
 * fallback for comments made some other way).
 */
function previewText(comment: CardCommentPreview): string {
	if (comment.body.trim() === "" && comment.imageCount > 0) return "Image";
	return comment.truncated ? `${comment.body}…` : comment.body;
}

/** Name shown for a comment whose author's account was deleted. */
export const UNKNOWN_AUTHOR = "Someone";

/**
 * The look of one comment on a card: avatar, name, time, an image hint and
 * the body clamped to two lines.
 */
export function CommentPreviewFace({
	comment,
}: {
	comment: CardCommentPreview;
}) {
	const name = comment.author?.displayName || UNKNOWN_AUTHOR;
	return (
		<span className="flex min-w-0 flex-1 items-start gap-2">
			<UserAvatar
				userId={comment.author?.id ?? null}
				name={name}
				size={20}
				className="mt-px"
			/>
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-baseline gap-1.5 text-xs">
					<span className="truncate font-medium text-neutral-800">{name}</span>
					<time
						dateTime={comment.createdAt}
						className="shrink-0 text-neutral-600 tabular-nums"
					>
						{formatRelativeTime(comment.createdAt)}
					</time>
					{comment.imageCount > 0 && (
						<span
							className="inline-flex shrink-0 items-center gap-0.5 self-center text-neutral-600"
							aria-label={`${comment.imageCount} ${
								comment.imageCount === 1 ? "image" : "images"
							}`}
						>
							<ImageIcon size={11} aria-hidden />
							{comment.imageCount}
						</span>
					)}
				</span>
				<span className="mt-0.5 line-clamp-2 block whitespace-pre-line break-words text-[13px] text-neutral-700 leading-snug">
					{previewText(comment)}
				</span>
			</span>
		</span>
	);
}
