import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import type { WorkItem } from "../../types";
import type { useBoard } from "./BoardContext";

const NONE: readonly WorkItem[] = [];

/**
 * The workspace's tasks without a column (#490), which the board itself leaves
 * out. They load again with every loaded board, so after each task event and
 * reconnect; a failed load keeps the last answer. `null` loads nothing.
 */
export function useUnplacedTasks(
	workspaceId: number | null,
	{
		columns,
		refreshTick,
	}: Pick<ReturnType<typeof useBoard>, "columns" | "refreshTick">,
): readonly WorkItem[] {
	const showToast = useShowToast();
	const [answer, setAnswer] = useState<{
		workspaceId: number;
		tasks: WorkItem[];
	} | null>(null);
	const requested = useRef(0);
	const applied = useRef(0);
	/** The workspace that has an answer, or was told that it has none. */
	const settledFor = useRef<number | null>(null);
	// The board first: its own error says enough when nothing can load.
	const loadFor = columns === null ? null : workspaceId;

	const load = useCallback(async () => {
		if (loadFor === null) return;
		const request = ++requested.current;
		try {
			const items = await api.listWorkItems(loadFor);
			if (request < applied.current) return;
			applied.current = request;
			settledFor.current = loadFor;
			setAnswer({
				workspaceId: loadFor,
				tasks: items.filter((item) => item.source === "tracker"),
			});
		} catch {
			if (request !== requested.current || settledFor.current === loadFor)
				return;
			settledFor.current = loadFor;
			showToast("Couldn't load tasks without a column.", "error");
		}
	}, [loadFor, showToast]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a newly loaded board means that a task may have changed.
	useEffect(() => {
		void load();
	}, [load, refreshTick]);

	const tasks = answer && answer.workspaceId === loadFor ? answer.tasks : NONE;
	// The board can be ahead of this list: a task it already shows has a column.
	return useMemo(() => {
		const placed = new Set(
			columns?.flatMap((column) => column.cards.map((card) => card.id)),
		);
		return tasks.some((task) => placed.has(task.id))
			? tasks.filter((task) => !placed.has(task.id))
			: tasks;
	}, [tasks, columns]);
}
