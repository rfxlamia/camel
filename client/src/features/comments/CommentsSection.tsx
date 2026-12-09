import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { formatRelativeTime } from "../../shared/formatting";
import type { PreparedImagePair } from "../../shared/imageAttachments";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { CommentComposer } from "./CommentComposer";
import type { CardComment } from "./commentTypes";
import type { MentionCandidate } from "./mentionQuery";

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
}: {
	cardId: number;
	refreshTick: number;
}) {
	const { activeWorkspaceId } = useWorkspace();
	const [comments, setComments] = useState<CardComment[] | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [members, setMembers] = useState<MentionCandidate[]>([]);
	const [notice, setNotice] = useState<string | null>(null);
	// Images already uploaded for a draft, so a retry after a failed post
	// reuses them instead of adding duplicate card attachments.
	const uploaded = useRef(new WeakMap<PreparedImagePair, number | null>());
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

	async function uploadImages(ws: number, images: PreparedImagePair[]) {
		const fresh = images.filter((p) => !uploaded.current.has(p));
		if (fresh.length > 0) {
			const res = await api.uploadCardAttachments(ws, cardId, fresh);
			// Accepted images come back in order; the rest hit the card limit.
			fresh.forEach((p, i) => {
				uploaded.current.set(p, res.attachments[i]?.id ?? null);
			});
			setNotice(res.rejectedCount > 0 ? (res.message ?? null) : null);
		}
		return images.flatMap((p) => {
			const id = uploaded.current.get(p);
			return id == null ? [] : [id];
		});
	}

	async function post(body: string, images: PreparedImagePair[]) {
		if (activeWorkspaceId === null) return;
		if (images.length === 0) setNotice(null);
		const ids = await uploadImages(activeWorkspaceId, images);
		const created =
			ids.length > 0
				? await api.createCardComment(activeWorkspaceId, cardId, body, ids)
				: await api.createCardComment(activeWorkspaceId, cardId, body);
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
			{comments !== null && comments.length === 0 && (
				<p className="mt-3 text-sm text-neutral-500">No comments yet.</p>
			)}
			{comments !== null && comments.length > 0 && (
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
							{c.attachments.length > 0 && (
								<div className="mt-2 flex flex-wrap gap-2">
									{c.attachments.map((a, i) => (
										<a
											key={a.id}
											href={a.originalUrl}
											target="_blank"
											rel="noreferrer"
										>
											<img
												src={a.thumbnailUrl}
												alt={`Image ${i + 1} from ${c.author?.displayName ?? "Someone"}`}
												className="h-20 w-20 rounded-md border border-neutral-200 object-cover"
											/>
										</a>
									))}
								</div>
							)}
						</li>
					))}
				</ol>
			)}
			{comments !== null && (
				<CommentComposer onSubmit={post} members={members} />
			)}
			{notice && (
				<p role="status" className="mt-1 text-neutral-600 text-sm">
					{notice}
				</p>
			)}
		</section>
	);
}
