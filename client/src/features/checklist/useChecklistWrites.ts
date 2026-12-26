import { useCallback, useMemo, useRef } from "react";
import { ApiError, refusalMessage } from "../../shared/apiRequest";
import {
	isOwnCardVersion,
	newestCardVersion,
	noteCardWrite,
} from "../../shared/cardVersionRegistry";

/** What became of a queued checklist write. */
export type ChecklistWriteOutcome<T> =
	| { kind: "ok"; value: T }
	/** The card changed elsewhere first (409); nothing was written. */
	| { kind: "conflict"; message: string }
	/** Dropped unsent because an earlier write in the queue hit a conflict. */
	| { kind: "dropped" }
	| { kind: "error" };

/**
 * Runs a card's checklist writes one at a time. Each one sends the card
 * version the shown items belong to (the `cardVersion` of the last list
 * load, or the card's own before the first load), moved forward only past
 * this client's own writes (see the card version registry). Two quick
 * toggles therefore never conflict with each other, while a teammate's
 * change since the load still answers 409. A conflict drops the writes
 * still queued behind it; the caller reverts them and reloads.
 */
export function useChecklistWrites(cardId: number, cardVersion: number) {
	const loadedRef = useRef<number | null>(null);
	const cardVersionRef = useRef(cardVersion);
	cardVersionRef.current = cardVersion;
	const chainRef = useRef<Promise<unknown>>(Promise.resolve());
	// Bumped by a conflict, so writes queued before it are dropped.
	const generationRef = useRef(0);

	const run = useCallback(
		<T extends { cardVersion: number }>(
			write: (version: number) => Promise<T>,
		): Promise<ChecklistWriteOutcome<T>> => {
			const generation = generationRef.current;
			const next = chainRef.current.then(
				async (): Promise<ChecklistWriteOutcome<T>> => {
					if (generation !== generationRef.current) return { kind: "dropped" };
					const held = loadedRef.current ?? cardVersionRef.current;
					const sent = newestCardVersion(cardId, held) ?? held;
					try {
						const value = await write(sent);
						noteCardWrite(cardId, sent, value.cardVersion);
						return { kind: "ok", value };
					} catch (error) {
						if (error instanceof ApiError && error.status === 409) {
							generationRef.current += 1;
							return {
								kind: "conflict",
								message: refusalMessage(error) ?? CHECKLIST_CONFLICT_MESSAGE,
							};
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

	/** Call with the `cardVersion` a list load answered. */
	const loaded = useCallback((version: number) => {
		if (Number.isFinite(version)) loadedRef.current = version;
	}, []);

	/**
	 * True when the card is at a version someone else made since the shown
	 * items were loaded, so the list should be reloaded.
	 */
	const isStale = useCallback(
		(version: number) => {
			const held = loadedRef.current;
			if (held === null) return false;
			const ours = newestCardVersion(cardId, held) ?? held;
			return version > ours && !isOwnCardVersion(cardId, version);
		},
		[cardId],
	);

	return useMemo(() => ({ run, loaded, isStale }), [run, loaded, isStale]);
}

/** Shown when a checklist write lost to a newer change of the card. */
const CHECKLIST_CONFLICT_MESSAGE =
	"Someone else changed this card. Showing the latest.";
