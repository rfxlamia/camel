import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import { useShowToast } from "../../shared/ToastContext";
import { isOverPage, openTaskKey, taskPath } from "../../shared/taskLink";
import type { Card } from "../../types";
import { getMissingCardRedirect } from "./cardPanel";

/**
 * The card the panel route shows, or the way out of it. Once the Board is
 * loaded, a panel whose card is not on it asks the server for the card and
 * closes. That covers invalid ids (R1.3), teammate deletes (R4.3) and SSE-drop
 * staleness, with a toast only if the panel was showing that card. A Subtask
 * never opens here (#476): it goes to the task drawer, also when the Board does
 * not show Subtasks. So does a Task of an archived project (#564). A drawer that
 * is open above the panel stays (#600). When a card opened on the Board is gone,
 * its panel goes back there and leaves no second Board in the history (#630).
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
	const location = useLocation();
	const locationRef = useRef(location);
	locationRef.current = location;
	const leaveTo = useCallback(
		(to: string) => {
			const { search, hash, state } = locationRef.current;
			if (openTaskKey(search) === null) return navigate(to, { replace: true });
			return navigate(
				{ pathname: "/board", search, hash },
				{ replace: true, state },
			);
		},
		[navigate],
	);
	const showToast = useShowToast();
	const shownIdRef = useRef<number | null>(null);
	const selfDeleteRef = useRef(false);
	/** The history entry that was left; a second step back would pass the Board. */
	const leftRef = useRef<string | null>(null);
	const entry = location.key;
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
		if (subtaskKey) void leaveTo(taskPath(subtaskKey));
	}, [subtaskKey, leaveTo]);

	useEffect(() => {
		if (!missing) return;
		const leave = async () => {
			if (leftRef.current === entry) return;
			leftRef.current = entry;
			const redirect = getMissingCardRedirect({
				cardId,
				boardLoaded: true,
				cardFound: false,
			});
			if (!redirect) return;
			const { search, state } = locationRef.current;
			const overBoard = openTaskKey(search) === null && isOverPage(state);
			// Replaced first, so that Forward does not meet the missing card.
			await leaveTo(redirect.to);
			if (overBoard) void navigate(-1);
		};
		const wasShown = cardId !== null && shownIdRef.current === cardId;
		if (
			cardId === null ||
			workspaceId === null ||
			(wasShown && selfDeleteRef.current)
		) {
			void leave();
			return;
		}
		// `missing` stays true across Board refreshes, so this asks once per entry.
		let active = true;
		api
			.getCard(workspaceId, cardId)
			.then((other) => {
				if (!active || shownRef.current) return;
				if (!(other.parent || other.projectArchived) || !other.key) {
					void leave();
					return;
				}
				if (wasShown && other.projectArchived)
					showToast(
						"This card's project was archived. Unsaved changes were not kept.",
						"info",
					);
				void leaveTo(taskPath(other.key));
			})
			.catch((error) => {
				if (!active || shownRef.current) return;
				if (wasShown && error instanceof ApiError && error.status === 404)
					showToast("This card was deleted.", "info");
				void leave();
			});
		return () => {
			active = false;
		};
	}, [missing, cardId, workspaceId, entry, leaveTo, navigate, showToast]);

	/** Marks the coming removal as the member's own; call the result to undo. */
	const onSelfDelete = useCallback(() => {
		selfDeleteRef.current = true;
		return () => {
			selfDeleteRef.current = false;
		};
	}, []);

	return { card, onSelfDelete };
}
