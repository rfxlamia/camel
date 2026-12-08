import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { formatRelativeTime } from "../../shared/formatting";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { CommentComposer } from "./CommentComposer";
import type { CardComment } from "./commentTypes";
import type { MentionCandidate } from "./mentionQuery";

/**
 * Card comments, oldest first. Fetched on open and after every board refresh
 * (a teammate's comment arrives as `comment.created`, which refreshes the
 * board), so new comments show up live. If the list can't load, the
 * section says so and hides the composer until a later fetch succeeds.
 */
export function CommentsSection({
	cardId,
	refreshTick,
}: {
	cardId: number;
	refreshTick: number;
}) {
	const { activeWorkspaceId } = useWorkspace();
	const [comments, setComments] = useState<CardComment[] | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [members, setMembers] = useState<MentionCandidate[]>([]);
	const latestRefreshTickRef = useRef(refreshTick);
	latestRefreshTickRef.current = refreshTick;

	useEffect(() => {
		if (activeWorkspaceId === null) return;
		const requestRefreshTick = refreshTick;
		let active = true;
		api
			.listCardComments(activeWorkspaceId, cardId)
			.then(({ comments: list }) => {
				if (active && latestRefreshTickRef.current === requestRefreshTick) {
					setComments(list);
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

	// Members for the @mention picker; without them the picker just stays hidden.
	useEffect(() => {
		if (activeWorkspaceId === null) return;
		let active = true;
		api
			.getWorkspaceMembers(activeWorkspaceId)
			.then(({ members: list }) => {
				if (active) setMembers(list);
			})
			.catch((err) => {
				console.warn("workspace members fetch failed", err);
				if (active) setMembers([]);
			});
		return () => {
			active = false;
		};
	}, [activeWorkspaceId]);

	async function post(body: string) {
		if (activeWorkspaceId === null) return;
		const created = await api.createCardComment(
			activeWorkspaceId,
			cardId,
			body,
		);
		setComments((prev) =>
			prev?.some((c) => c.id === created.id)
				? prev
				: [...(prev ?? []), created],
		);
	}

	return (
		<section
			aria-label="Comments"
			className="border-t border-neutral-200 px-4 py-4"
		>
			<h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-neutral-500">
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
			{!loadFailed && comments !== null && comments.length === 0 && (
				<p className="mt-3 text-sm text-neutral-500">No comments yet.</p>
			)}
			{!loadFailed && comments !== null && comments.length > 0 && (
				<ol className="mt-3 space-y-3">
					{comments.map((c) => (
						<li key={c.id} className="text-sm">
							<div className="flex items-baseline justify-between gap-4">
								<span className="font-medium text-neutral-900">
									{c.author?.displayName ?? "Someone"}
								</span>
								<time
									dateTime={c.createdAt}
									className="shrink-0 tabular-nums text-xs text-neutral-400"
								>
									{formatRelativeTime(c.createdAt)}
								</time>
							</div>
							<p className="mt-1 whitespace-pre-wrap break-words leading-snug text-neutral-700">
								{c.body}
							</p>
						</li>
					))}
				</ol>
			)}
			{!loadFailed && <CommentComposer onSubmit={post} members={members} />}
		</section>
	);
}
