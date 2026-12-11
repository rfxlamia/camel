import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	CHECKLIST_CONFLICT_MESSAGE,
	ChecklistAddForm,
	type ChecklistItem,
	type ChecklistWriteOutcome,
	useChecklistWrites,
} from "../checklist";

export interface ChecklistSummary {
	done: number;
	total: number;
}

interface Props {
	cardId: number;
	/** Sent with every write; a stale one is refused with a conflict. */
	cardVersion: number;
	/** The card's saved counts; a change from elsewhere reloads the list. */
	summaryKey: string;
	/** Reports the list's own counts so the chip's bar follows each toggle. */
	onSummary: (summary: ChecklistSummary) => void;
}

const messageClass = "px-1 py-2 text-neutral-600 text-sm";

/**
 * Checkable items for a card's checklist popover. Mounted only while the
 * popover is open. Each toggle flips at once and is reverted if the save
 * fails. New items can be added here; removing them stays in the detail panel.
 */
export function CardChecklistItems({
	cardId,
	cardVersion,
	summaryKey,
	onSummary,
}: Props) {
	const { activeWorkspaceId: ws } = useWorkspace();
	const [items, setItems] = useState<ChecklistItem[] | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [reloadTick, setReloadTick] = useState(0);
	const writes = useChecklistWrites(cardId, cardVersion);
	const { run: runWrite, loaded: noteLoaded, isStale } = writes;
	const cardVersionRef = useRef(cardVersion);
	cardVersionRef.current = cardVersion;
	const pendingRef = useRef(new Set<number>());
	// Bumped by every toggle: a list fetched before it may be stale.
	const toggleEpochRef = useRef(0);
	// Adds in flight; they have no item id yet.
	const addingRef = useRef(0);
	const containerRef = useRef<HTMLDivElement>(null);
	const onSummaryRef = useRef(onSummary);
	onSummaryRef.current = onSummary;

	// biome-ignore lint/correctness/useExhaustiveDependencies: summaryKey and reloadTick are refetch triggers.
	useEffect(() => {
		if (ws === null || pendingRef.current.size > 0 || addingRef.current > 0)
			return;
		const epoch = toggleEpochRef.current;
		let active = true;
		api
			.listChecklistItems(ws, cardId)
			.then(({ items: list, cardVersion: listVersion }) => {
				if (!active || epoch !== toggleEpochRef.current) return;
				noteLoaded(listVersion);
				setItems(list);
				// A teammate's change can land while this load is in flight.
				if (isStale(cardVersionRef.current)) setReloadTick((t) => t + 1);
				setLoadFailed(false);
			})
			.catch(() => {
				if (active) setLoadFailed(true);
			});
		return () => {
			active = false;
		};
	}, [ws, cardId, summaryKey, reloadTick, noteLoaded, isStale]);

	// A teammate's change can keep the done/total counts (one item checked,
	// another unchecked), so a newer card version someone else made reloads
	// the list too. A reload that lands mid-toggle is dropped; the next write
	// then answers 409, which reloads.
	useEffect(() => {
		if (isStale(cardVersion)) setReloadTick((t) => t + 1);
	}, [cardVersion, isStale]);

	const loaded = items !== null;
	useEffect(() => {
		if (!loaded) return;
		// First checkbox, or the add field when the list is empty.
		const frame = requestAnimationFrame(() =>
			containerRef.current?.querySelector<HTMLInputElement>("input")?.focus(),
		);
		return () => cancelAnimationFrame(frame);
	}, [loaded]);

	useEffect(() => {
		if (!items) return;
		onSummaryRef.current({
			done: items.filter((i) => i.done).length,
			total: items.length,
		});
	}, [items]);

	/** Explains a failed write; a conflict also reloads the list. */
	const report = useCallback(
		(outcome: ChecklistWriteOutcome<unknown>, failed: string) => {
			if (outcome.kind === "conflict") {
				setError(CHECKLIST_CONFLICT_MESSAGE);
				setReloadTick((t) => t + 1);
			} else if (outcome.kind === "error") {
				setError(failed);
			}
		},
		[],
	);

	const toggle = useCallback(
		async (item: ChecklistItem) => {
			if (ws === null || pendingRef.current.has(item.id)) return;
			const done = !item.done;
			pendingRef.current.add(item.id);
			toggleEpochRef.current += 1;
			setError(null);
			const flip = (value: boolean) =>
				setItems((prev) =>
					prev
						? prev.map((i) => (i.id === item.id ? { ...i, done: value } : i))
						: prev,
				);
			flip(done);
			const outcome = await runWrite((version) =>
				api.updateChecklistItem(ws, cardId, item.id, { done }, version),
			);
			pendingRef.current.delete(item.id);
			if (outcome.kind !== "ok") {
				flip(!done);
				report(outcome, "Couldn't update the checklist. Try again.");
			}
		},
		[ws, cardId, runWrite, report],
	);

	const add = async (title: string) => {
		if (ws === null) return false;
		addingRef.current += 1;
		toggleEpochRef.current += 1;
		setError(null);
		const outcome = await runWrite((version) =>
			api.addChecklistItem(ws, cardId, title, version),
		);
		addingRef.current -= 1;
		if (outcome.kind !== "ok") {
			report(outcome, "Couldn't add the item. Try again.");
			return false;
		}
		const { cardVersion: _version, ...created } = outcome.value;
		setItems((prev) =>
			!prev || prev.some((i) => i.id === created.id)
				? prev
				: [...prev, created],
		);
		return true;
	};

	if (loadFailed && !items) {
		return (
			<div className="flex items-center justify-between gap-2 px-1 py-1">
				<p className="text-neutral-600 text-sm">Couldn't load the checklist.</p>
				<button
					type="button"
					onClick={() => setReloadTick((t) => t + 1)}
					className="rounded-full px-2.5 py-1 text-sm font-semibold text-primary-700 hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Retry
				</button>
			</div>
		);
	}
	if (!items) return <p className={messageClass}>Loading checklist…</p>;

	return (
		<div ref={containerRef}>
			{items.length === 0 && <p className={messageClass}>No items yet.</p>}
			<ul className="max-h-64 space-y-0.5 overflow-y-auto overscroll-contain">
				{items.map((item) => (
					<li key={item.id}>
						<label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-neutral-100 any-pointer-coarse:min-h-11">
							<input
								type="checkbox"
								checked={item.done}
								onChange={() => void toggle(item)}
								className="mt-0.5 size-4 shrink-0 accent-primary-600"
							/>
							<span
								className={`min-w-0 flex-1 break-words ${
									item.done
										? "text-neutral-600 line-through"
										: "text-neutral-900"
								}`}
							>
								{item.title}
							</span>
						</label>
					</li>
				))}
			</ul>
			{error && (
				<p role="alert" className="px-1 pt-2 text-error-900 text-sm">
					{error}
				</p>
			)}
			<ChecklistAddForm onAdd={add} />
		</div>
	);
}
