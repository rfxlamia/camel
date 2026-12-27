import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { api } from "../../api";
import type { PreparedImagePair } from "../../shared/imageAttachments";
import type { Card } from "../../types";
import { ChecklistSection } from "../checklist";
import { CommentsSection } from "../comments";
import { useBoard } from "./BoardContext";
import CardAttachments from "./CardAttachments";

/**
 * The checklist, images and comments of a Task with a column, or of a Subtask,
 * for the task drawer; the Board's own card panel has them for its cards.
 * Mount it keyed by item.
 */
export function SubtaskCardSections({
	children,
	workspaceId,
	cardId,
	onCommentDraft,
}: {
	children?: ReactNode;
	workspaceId: number;
	cardId: number;
	/** Told whether a comment was started; stable. */
	onCommentDraft?: (hasDraft: boolean) => void;
}) {
	const { refreshTick } = useBoard();
	const [card, setCard] = useState<Card | null>(null);
	const [failed, setFailed] = useState(false);
	const requestRef = useRef(0);

	/** Never rejects: a failed reload keeps the card that is shown. */
	const load = useCallback(async () => {
		const request = ++requestRef.current;
		try {
			const loaded = await api.getCard(workspaceId, cardId);
			if (request !== requestRef.current) return;
			setCard(loaded);
			setFailed(false);
		} catch (error) {
			console.warn("subtask card fetch failed", error);
			if (request === requestRef.current) setFailed(true);
		}
	}, [workspaceId, cardId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a Board refresh reloads the card.
	useEffect(() => {
		void load();
		return () => {
			requestRef.current += 1;
		};
	}, [load, refreshTick]);

	const upload = async (pairs: PreparedImagePair[]) => {
		const response = await api.uploadCardAttachments(
			workspaceId,
			cardId,
			pairs,
		);
		await load();
		return response;
	};
	const remove = async (attachmentId: number) => {
		await api.deleteCardAttachment(workspaceId, cardId, attachmentId);
		await load();
	};

	return (
		<div className="-mx-4 mt-6">
			{!card && failed && (
				<div className="mt-10 border-neutral-200 border-t pt-6 text-sm">
					<p role="alert" className="text-neutral-700">
						Couldn't load the checklist, images and comments.
					</p>
					<button
						type="button"
						onClick={() => void load()}
						className="mt-2 font-medium text-primary-700 hover:text-primary-800"
					>
						Try again
					</button>
				</div>
			)}
			{card && (
				<ChecklistSection
					cardId={cardId}
					cardVersion={card.version}
					refreshTick={refreshTick}
				/>
			)}
			{children && <div className="px-4">{children}</div>}
			{card && (
				<>
					<CardAttachments
						compactEmpty
						card={card}
						workspaceId={workspaceId}
						onUpload={upload}
						onDelete={remove}
					/>
					<CommentsSection
						cardId={cardId}
						refreshTick={refreshTick}
						onDraftChange={onCommentDraft}
					/>
				</>
			)}
		</div>
	);
}
