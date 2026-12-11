import { useCallback, useEffect, useRef } from "react";
import { ApiError } from "../../shared/apiRequest";
import {
	newestCardVersion,
	noteCardVersion,
} from "../../shared/cardVersionRegistry";

/** What became of a queued checklist write. */
export type ChecklistWriteOutcome<T> =
	| { kind: "ok"; value: T }
	/** The card changed elsewhere first (409); nothing was written. */
	| { kind: "conflict" }
	/** Dropped unsent because an earlier write in the queue hit a conflict. */
	| { kind: "dropped" }
	| { kind: "error" };

/**
 * Runs a card's checklist writes one at a time, each with the newest card
 * version known: the card's own (which rises when the board refreshes), the
 * one the previous write returned, or one another inline editor noted in the
 * card version registry. Two quick toggles therefore never
 * send the same version and conflict with each other. A conflict drops the
 * writes still queued behind it; the caller reverts them and resyncs.
 */
export function useChecklistWrites(cardId: number, cardVersion: number) {
	const latestRef = useRef(cardVersion);
	const chainRef = useRef<Promise<unknown>>(Promise.resolve());
	// Bumped by a conflict, so writes queued before it are dropped.
	const generationRef = useRef(0);

	useEffect(() => {
		latestRef.current = Math.max(latestRef.current, cardVersion);
	}, [cardVersion]);

	return useCallback(
		<T extends { cardVersion: number }>(
			write: (version: number) => Promise<T>,
		): Promise<ChecklistWriteOutcome<T>> => {
			const generation = generationRef.current;
			const next = chainRef.current.then(
				async (): Promise<ChecklistWriteOutcome<T>> => {
					if (generation !== generationRef.current) return { kind: "dropped" };
					try {
						const value = await write(
							newestCardVersion(cardId, latestRef.current) ?? latestRef.current,
						);
						if (Number.isFinite(value.cardVersion)) {
							latestRef.current = Math.max(
								latestRef.current,
								value.cardVersion,
							);
							noteCardVersion(cardId, value.cardVersion);
						}
						return { kind: "ok", value };
					} catch (error) {
						if (error instanceof ApiError && error.status === 409) {
							generationRef.current += 1;
							return { kind: "conflict" };
						}
						return { kind: "error" };
					}
				},
			);
			chainRef.current = next;
			return next;
		},
		[cardId],
	);
}

/** Shown when a checklist write lost to a newer change of the card. */
export const CHECKLIST_CONFLICT_MESSAGE =
	"Someone else changed this card. Showing the latest.";
