import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { ChecklistAddForm, type ChecklistItem } from "../checklist";

export interface ChecklistSummary {
	done: number;
	total: number;
}

interface Props {
	cardId: number;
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
export function CardChecklistItems({ cardId, summaryKey, onSummary }: Props) {
	const { activeWorkspaceId: ws } = useWorkspace();
	const [items, setItems] = useState<ChecklistItem[] | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [reloadTick, setReloadTick] = useState(0);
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
			.then(({ items: list }) => {
				if (!active || epoch !== toggleEpochRef.current) return;
				setItems(list);
				setLoadFailed(false);
			})
			.catch(() => {
				if (active) setLoadFailed(true);
			});
		return () => {
			active = false;
		};
	}, [ws, cardId, summaryKey, reloadTick]);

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
			try {
				await api.updateChecklistItem(ws, cardId, item.id, { done });
			} catch {
				flip(!done);
				setError("Couldn't update the checklist. Try again.");
			} finally {
				pendingRef.current.delete(item.id);
			}
		},
		[ws, cardId],
	);

	const add = async (title: string) => {
		if (ws === null) return false;
		addingRef.current += 1;
		toggleEpochRef.current += 1;
		setError(null);
		try {
			const created = await api.addChecklistItem(ws, cardId, title);
			setItems((prev) =>
				!prev || prev.some((i) => i.id === created.id)
					? prev
					: [...prev, created],
			);
			return true;
		} catch {
			setError("Couldn't add the item. Try again.");
			return false;
		} finally {
			addingRef.current -= 1;
		}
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
