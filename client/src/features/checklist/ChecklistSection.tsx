import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { ChecklistAddForm } from "./ChecklistAddForm";
import type { ChecklistItem } from "./checklistTypes";

/**
 * Card checklist (#237): check, add and remove items. Each write updates the
 * list from the server's reply; a board refresh (`card.updated`) refetches so
 * teammates' changes show up live.
 */
export function ChecklistSection({
	cardId,
	refreshTick,
}: {
	cardId: number;
	refreshTick: number;
}) {
	const { activeWorkspaceId: ws } = useWorkspace();
	const [items, setItems] = useState<ChecklistItem[]>([]);
	const [error, setError] = useState<string | null>(null);
	const latestRefreshTickRef = useRef(refreshTick);
	latestRefreshTickRef.current = refreshTick;

	useEffect(() => {
		if (ws === null) return;
		const requestRefreshTick = refreshTick;
		let active = true;
		api
			.listChecklistItems(ws, cardId)
			.then(({ items: list }) => {
				if (active && latestRefreshTickRef.current === requestRefreshTick) {
					setItems(list);
				}
			})
			.catch((err) => console.warn("checklist fetch failed", err));
		return () => {
			active = false;
		};
	}, [ws, cardId, refreshTick]);

	async function attempt(write: (workspaceId: number) => Promise<void>) {
		if (ws === null) return false;
		setError(null);
		try {
			await write(ws);
			return true;
		} catch {
			setError("Couldn't update the checklist. Try again.");
			return false;
		}
	}

	const add = (title: string) =>
		attempt(async (w) => {
			const created = await api.addChecklistItem(w, cardId, title);
			setItems((prev) =>
				prev.some((i) => i.id === created.id) ? prev : [...prev, created],
			);
		});

	const toggle = (item: ChecklistItem) =>
		attempt(async (w) => {
			const updated = await api.updateChecklistItem(w, cardId, item.id, {
				done: !item.done,
			});
			setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
		});

	const remove = (item: ChecklistItem) =>
		attempt(async (w) => {
			await api.removeChecklistItem(w, cardId, item.id);
			setItems((prev) => prev.filter((i) => i.id !== item.id));
		});

	const done = items.filter((i) => i.done).length;

	return (
		<section
			aria-label="Checklist"
			className="border-t border-neutral-200 px-4 py-4"
		>
			<h3 className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.08em] text-neutral-500">
				Checklist
				{items.length > 0 && (
					<span
						aria-label={`${done} of ${items.length} done`}
						className="tabular-nums normal-case tracking-normal"
					>
						{done}/{items.length}
					</span>
				)}
			</h3>
			{items.length > 0 && (
				<ul className="mt-3 space-y-1">
					{items.map((item) => (
						<li key={item.id} className="group flex items-center gap-2">
							<input
								type="checkbox"
								id={`checklist-item-${item.id}`}
								checked={item.done}
								onChange={() => void toggle(item)}
								className="h-4 w-4 accent-primary-600"
							/>
							<label
								htmlFor={`checklist-item-${item.id}`}
								className={`min-w-0 flex-1 break-words text-sm ${
									item.done
										? "text-neutral-400 line-through"
										: "text-neutral-800"
								}`}
							>
								{item.title}
							</label>
							<button
								type="button"
								aria-label={`Remove ${item.title}`}
								onClick={() => void remove(item)}
								className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
							>
								<X size={14} aria-hidden />
							</button>
						</li>
					))}
				</ul>
			)}
			{error && (
				<p role="alert" className="mt-2 text-sm text-error-500">
					{error}
				</p>
			)}
			<ChecklistAddForm onAdd={add} />
		</section>
	);
}
