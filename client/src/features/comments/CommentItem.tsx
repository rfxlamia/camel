import { formatRelativeTime } from "../../shared/formatting";
import type { CardComment } from "./commentTypes";

/** One comment in full: author, time, the whole body and its images. */
export function CommentItem({ comment }: { comment: CardComment }) {
	const name = comment.author?.displayName ?? "Someone";
	return (
		<>
			<div className="flex items-baseline justify-between gap-4">
				<span className="font-medium text-neutral-900">{name}</span>
				<time
					dateTime={comment.createdAt}
					className="shrink-0 tabular-nums text-xs text-neutral-600"
				>
					{formatRelativeTime(comment.createdAt)}
				</time>
			</div>
			<p className="mt-1 whitespace-pre-wrap break-words leading-snug text-neutral-700">
				{comment.body}
			</p>
			{comment.attachments.length > 0 && (
				<div className="mt-2 flex flex-wrap gap-2">
					{comment.attachments.map((a, i) => (
						<a key={a.id} href={a.originalUrl} target="_blank" rel="noreferrer">
							<img
								src={a.thumbnailUrl}
								alt={`Image ${i + 1} from ${name}`}
								className="h-20 w-20 rounded-md border border-neutral-200 object-cover"
							/>
						</a>
					))}
				</div>
			)}
		</>
	);
}
