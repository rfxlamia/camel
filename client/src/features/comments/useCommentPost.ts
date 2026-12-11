import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { PreparedImagePair } from "../../shared/imageAttachments";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { CardComment } from "./commentTypes";
import type { MentionCandidate } from "./mentionQuery";

/**
 * Workspace members for the @mention picker, loaded while `enabled`. Without
 * them the picker just stays hidden.
 */
export function useWorkspaceMembers(enabled = true): MentionCandidate[] {
	const { activeWorkspaceId } = useWorkspace();
	const [members, setMembers] = useState<MentionCandidate[]>([]);
	useEffect(() => {
		if (!enabled || activeWorkspaceId === null) return;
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
	}, [activeWorkspaceId, enabled]);
	return members;
}

/**
 * Posts a comment on a card, uploading its images first. Images already
 * uploaded for a draft are remembered, so a retry after a failed post reuses
 * them instead of adding duplicate card attachments. `notice` explains images
 * the card's attachment limit turned away.
 */
export function useCommentPost(cardId: number) {
	const { activeWorkspaceId } = useWorkspace();
	const [notice, setNotice] = useState<string | null>(null);
	const uploaded = useRef(new WeakMap<PreparedImagePair, number | null>());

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

	async function post(
		body: string,
		images: PreparedImagePair[],
	): Promise<CardComment | null> {
		if (activeWorkspaceId === null) return null;
		if (images.length === 0) setNotice(null);
		const ids = await uploadImages(activeWorkspaceId, images);
		return ids.length > 0
			? api.createCardComment(activeWorkspaceId, cardId, body, ids)
			: api.createCardComment(activeWorkspaceId, cardId, body);
	}

	return { post, notice };
}
