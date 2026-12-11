import { useEffect, useState } from "react";
import { api } from "../../api";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	type CardComment,
	CommentComposer,
	CommentItem,
	useCommentPost,
	useWorkspaceMembers,
} from "../comments";
import type { CardCommentPreview } from "./boardTypes";
import { CommentPreviewFace } from "./CardCommentPreviewFace";

/**
 * The Reply popover's content. Mounted only while the popover is open, so
 * the members for @mentions load then and not for every card on the board.
 * A reply is a new comment on the card, started with `@author `.
 */
export function CardCommentReply({
	cardId,
	replyTo,
	onPosted,
}: {
	cardId: number;
	replyTo: CardCommentPreview;
	onPosted: (comment: CardComment) => void;
}) {
	const members = useWorkspaceMembers();
	const { post, notice } = useCommentPost(cardId);
	const username = replyTo.author?.username;
	return (
		<div className="px-1">
			<CommentComposer
				members={members}
				initialBody={username ? `@${username} ` : ""}
				autoFocus
				onSubmit={async (body, images) => {
					const created = await post(body, images);
					if (created) onPosted(created);
				}}
			/>
			{notice && (
				<p role="status" className="mt-1 text-neutral-600 text-sm">
					{notice}
				</p>
			)}
		</div>
	);
}

/**
 * The read-only comment popover's content: the whole comment with its
 * images, loaded from the card's comments. Until then, or if that fails or
 * the comment is gone, it shows the card's preview of it.
 */
export function CardCommentFull({
	cardId,
	preview,
}: {
	cardId: number;
	preview: CardCommentPreview;
}) {
	const { activeWorkspaceId } = useWorkspace();
	const [comment, setComment] = useState<CardComment | null>(null);
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

	useEffect(() => {
		if (activeWorkspaceId === null) return;
		let active = true;
		api
			.listCardComments(activeWorkspaceId, cardId)
			.then(({ comments }) => {
				if (!active) return;
				setComment(comments.find((c) => c.id === preview.id) ?? null);
				setState("ready");
			})
			.catch((err) => {
				console.warn("card comment fetch failed", err);
				if (active) setState("failed");
			});
		return () => {
			active = false;
		};
	}, [activeWorkspaceId, cardId, preview.id]);

	if (comment) {
		// Comments run up to 5,000 characters: keep the popover on screen.
		return (
			<div className="max-h-[min(60vh,28rem)] overflow-y-auto px-1 text-sm">
				<CommentItem comment={comment} />
			</div>
		);
	}
	return (
		<div className="px-1">
			<CommentPreviewFace comment={preview} />
			{state === "loading" && (
				<p className="mt-2 text-neutral-600 text-sm">Loading…</p>
			)}
			{state === "failed" && (
				<p role="alert" className="mt-2 text-error-500 text-sm">
					Couldn't load the full comment.
				</p>
			)}
		</div>
	);
}
