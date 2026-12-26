import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { ChecklistAddForm } from "./ChecklistAddForm";
import type { ChecklistItem } from "./checklistTypes";
import {
	type ChecklistWriteOutcome,
	useChecklistWrites,
} from "./useChecklistWrites";

/**
 * Card checklist (#237): check, add and remove items. Each write updates the
 * list from the server's reply; a board refresh (`card.updated`) refetches so
 * teammates' changes show up live.
 */
export function ChecklistSection({
	cardId,
	cardVersion,
	refreshTick,
}: {
	cardId: number;
	/** Sent with every write; a stale one is refused with a conflict. */
	cardVersion: number;
	refreshTick: number;
}) {
	const { activeWorkspaceId: ws } = useWorkspace();
	const [items, setItems] = useState<ChecklistItem[]>([]);
	/** Its project is archived: the list can only be read. */
	const [archived, setArchived] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [reloadTick, setReloadTick] = useState(0);
	const writes = useChecklistWrites(cardId, cardVersion);
	const { loaded: noteLoaded } = writes;
	const latestRefreshTickRef = useRef(refreshTick);
	latestRefreshTickRef.current = refreshTick;

	// biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick refetches after a conflict.
	useEffect(() => {
		if (ws === null) return;
		const requestRefreshTick = refreshTick;
		let active = true;
		api
			.listChecklistItems(ws, cardId)
			.then(({ items: list, cardVersion: listVersion, projectArchived }) => {
				if (active && latestRefreshTickRef.current === requestRefreshTick) {
					noteLoaded(listVersion);
					setItems(list);
					setArchived(projectArchived === true);
				}
			})
			.catch((err) => console.warn("checklist fetch failed", err));
		return () => {
			active = false;
		};
	}, [ws, cardId, refreshTick, reloadTick, noteLoaded]);

	/** Runs one write; on failure shows why, and on a conflict resyncs. */
	async function attempt<T extends { cardVersion: number }>(
		write: (workspaceId: number, version: number) => Promise<T>,
	): Promise<ChecklistWriteOutcome<T>> {
		if (ws === null) return { kind: "error" };
		setError(null);
		const outcome = await writes.run((version) => write(ws, version));
		if (outcome.kind === "conflict") {
			setError(outcome.message);
			setReloadTick((t) => t + 1);
		} else if (outcome.kind === "error") {
			setError("Couldn't update the checklist. Try again.");
		}
		return outcome;
	}

	const add = async (title: string) => {
		const outcome = await attempt((w, version) =>
			api.addChecklistItem(w, cardId, title, version),
		);
		if (outcome.kind !== "ok") return false;
		const { cardVersion: _v, ...created } = outcome.value;
		setItems((prev) =>
			prev.some((i) => i.id === created.id) ? prev : [...prev, created],
		);
		return true;
	};

	const toggle = async (item: ChecklistItem) => {
		const outcome = await attempt((w, version) =>
			api.updateChecklistItem(
				w,
				cardId,
				item.id,
				{ done: !item.done },
				version,
			),
		);
		if (outcome.kind !== "ok") return;
		const { cardVersion: _v, ...updated } = outcome.value;
		setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
	};

	const remove = async (item: ChecklistItem) => {
		const outcome = await attempt((w, version) =>
			api.removeChecklistItem(w, cardId, item.id, version),
		);
		if (outcome.kind !== "ok") return;
		setItems((prev) => prev.filter((i) => i.id !== item.id));
	};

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
								disabled={archived}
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
							{!archived && (
								<button
									type="button"
									aria-label={`Remove ${item.title}`}
									onClick={() => void remove(item)}
									className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
								>
									<X size={14} aria-hidden />
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			{error && (
				<p role="alert" className="mt-2 text-sm text-error-500">
					{error}
				</p>
			)}
			{!archived && <ChecklistAddForm onAdd={add} />}
		</section>
	);
}
