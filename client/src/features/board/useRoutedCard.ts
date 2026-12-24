import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import type { Card } from "../../types";
import { getMissingCardRedirect } from "./cardPanel";

/**
 * The card the panel route shows, or the way out of it. Once the Board is
 * loaded, a panel whose card is not on it closes. That covers invalid ids
 * (R1.3), teammate deletes (R4.3) and SSE-drop staleness, with a toast only if
 * the panel was showing that card. A Subtask never opens here (#476): it goes
 * to its own page, also when the Board does not show Subtasks.
 */
export function useRoutedCard({
	workspaceId,
	cardId,
	found,
	boardLoaded,
}: {
	workspaceId: number | null;
	cardId: number | null;
	found: Card | null;
	boardLoaded: boolean;
}) {
	const navigate = useNavigate();
	const showToast = useShowToast();
	const shownIdRef = useRef<number | null>(null);
	const selfDeleteRef = useRef(false);
	const subtaskKey = found?.parent ? found.key : null;
	const card = subtaskKey ? null : found;
	const shown = card !== null;
	// Re-read by a late answer; the Board can have loaded the card since.
	const shownRef = useRef(shown);
	shownRef.current = shown;
	const missing = boardLoaded && found === null;

	useEffect(() => {
		if (shown) shownIdRef.current = cardId;
	}, [shown, cardId]);

	useEffect(() => {
		if (subtaskKey)
			navigate(`/tracker/${encodeURIComponent(subtaskKey)}`, { replace: true });
	}, [subtaskKey, navigate]);

	useEffect(() => {
		if (!missing) return;
		const leave = () => {
			const redirect = getMissingCardRedirect({
				cardId,
				boardLoaded: true,
				cardFound: false,
			});
			if (redirect) navigate(redirect.to, { replace: redirect.replace });
		};
		if (cardId !== null && shownIdRef.current === cardId) {
			if (!selfDeleteRef.current) showToast("This card was deleted.", "info");
			leave();
			return;
		}
		if (cardId === null || workspaceId === null) {
			leave();
			return;
		}
		// `missing` stays true across Board refreshes, so this asks once.
		let active = true;
		api
			.getCard(workspaceId, cardId)
			.then((other) => {
				if (!active || shownRef.current) return;
				if (other.parent && other.key)
					navigate(`/tracker/${encodeURIComponent(other.key)}`, {
						replace: true,
					});
				else leave();
			})
			.catch(() => {
				if (active && !shownRef.current) leave();
			});
		return () => {
			active = false;
		};
	}, [missing, cardId, workspaceId, navigate, showToast]);

	/** Marks the coming removal as the member's own; call the result to undo. */
	const onSelfDelete = useCallback(() => {
		selfDeleteRef.current = true;
		return () => {
			selfDeleteRef.current = false;
		};
	}, []);

	return { card, onSelfDelete };
}
