import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { PreparedImagePair } from "../../shared/imageAttachments";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { CommentComposer } from "./CommentComposer";
import { CommentItem } from "./CommentItem";
import type { CardComment } from "./commentTypes";
import { useCommentPost, useWorkspaceMembers } from "./useCommentPost";

/**
 * Card comments, oldest first. Fetched on open and after every board refresh
 * (a teammate's comment arrives as `comment.created`, which refreshes the
 * board), so new comments show up live. If the first load fails, the
 * section says so and hides the composer until a later fetch succeeds; a
 * failed refresh after that keeps the list and the composer (and its draft)
 * and only shows the error.
 */
export function CommentsSection({
	cardId,
	refreshTick,
	variant = "default",
	onDraftChange,
}: {
	cardId: number;
	refreshTick: number;
	variant?: "default" | "thread";
	onDraftChange?: (hasDraft: boolean) => void;
}) {
	const { activeWorkspaceId } = useWorkspace();
	const [comments, setComments] = useState<CardComment[] | null>(null);
	/** Its project is archived: comments can only be read. */
	const [archived, setArchived] = useState(false);
	const [loadFailed, setLoadFailed] = useState(false);
	const members = useWorkspaceMembers();
	const { post: postComment, notice } = useCommentPost(cardId);
	const latestRefreshTickRef = useRef(refreshTick);
	latestRefreshTickRef.current = refreshTick;

	useEffect(() => {
		if (activeWorkspaceId === null) return;
		const requestRefreshTick = refreshTick;
		let active = true;
		api
			.listCardComments(activeWorkspaceId, cardId)
			.then(({ comments: list, projectArchived = false }) => {
				if (active && latestRefreshTickRef.current === requestRefreshTick) {
					setComments(list);
					setArchived(projectArchived);
					setLoadFailed(false);
				}
			})
			.catch((err) => {
				console.warn("card comments fetch failed", err);
				if (active && latestRefreshTickRef.current === requestRefreshTick) {
					setLoadFailed(true);
				}
			});
		return () => {
			active = false;
		};
	}, [activeWorkspaceId, cardId, refreshTick]);

	async function post(body: string, images: PreparedImagePair[]) {
		const created = await postComment(body, images);
		if (!created) return;
		setComments((prev) =>
			prev?.some((c) => c.id === created.id)
				? prev
				: [...(prev ?? []), created],
		);
	}

	return (
		<section
			aria-label="Comments"
			className={
				variant === "thread"
					? "px-6 py-4"
					: "border-t border-neutral-200 px-4 py-4"
			}
		>
			<h3
				className={
					variant === "thread"
						? "sr-only"
						: "text-xs font-semibold uppercase tracking-[0.08em] text-neutral-500"
				}
			>
				Comments
			</h3>
			{loadFailed && (
				<p role="alert" className="mt-3 text-sm text-error-500">
					Couldn't load comments.
				</p>
			)}
			{!loadFailed && comments === null && (
				<p className="mt-3 text-sm text-neutral-500">Loading comments...</p>
			)}
			{comments !== null && comments.length === 0 && (
				<p className="mt-3 text-sm text-neutral-500">No comments yet.</p>
			)}
			{comments !== null && comments.length > 0 && (
				<ol className="mt-3 space-y-3">
					{comments.map((c) => (
						<li key={c.id} className="text-sm">
							<CommentItem comment={c} variant={variant} />
						</li>
					))}
				</ol>
			)}
			{comments !== null && !archived && (
				<CommentComposer
					onSubmit={post}
					onDraftChange={onDraftChange}
					members={members}
				/>
			)}
			{notice && (
				<p role="status" className="mt-1 text-neutral-600 text-sm">
					{notice}
				</p>
			)}
		</section>
	);
}
