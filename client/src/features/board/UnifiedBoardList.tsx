import { useEffect, useState } from "react";
import { api } from "../../api";
import type { WorkItem } from "../tracker";
import type { useBoard } from "./BoardContext";

type LiveBoard = Pick<
	ReturnType<typeof useBoard>,
	"subscribeCardEvents" | "subscribeTrackerEvents" | "connectionRevision"
>;

export function UnifiedBoardList({
	workspaceId,
	board,
	filter,
}: {
	workspaceId: number;
	board: LiveBoard;
	filter?: (item: WorkItem) => boolean;
}) {
	const [items, setItems] = useState<WorkItem[]>();
	const [failed, setFailed] = useState(false);
	const { subscribeCardEvents, subscribeTrackerEvents, connectionRevision } =
		board;

	// biome-ignore lint/correctness/useExhaustiveDependencies: A reconnected event stream needs a fresh snapshot.
	useEffect(() => {
		// The caller keys the List by workspace. Each effect and request also
		// has its own lifetime, including reconnects within one workspace.
		let latestRequest = 0;
		const reload = async () => {
			const request = ++latestRequest;
			try {
				const rows = await api.listWorkItems(workspaceId);
				if (request !== latestRequest) return;
				setItems(rows);
				setFailed(false);
			} catch {
				if (request === latestRequest) setFailed(true);
			}
		};
		const unsubscribeCards = subscribeCardEvents(() => void reload());
		const unsubscribeTracker = subscribeTrackerEvents(() => void reload());
		void reload();
		return () => {
			latestRequest++;
			unsubscribeCards();
			unsubscribeTracker();
		};
	}, [
		workspaceId,
		subscribeCardEvents,
		subscribeTrackerEvents,
		connectionRevision,
	]);

	if (!items) {
		return failed ? (
			<p role="alert">Couldn't load tasks.</p>
		) : (
			<p role="status">Loading tasks…</p>
		);
	}
	const visibleItems = filter ? items.filter(filter) : items;
	if (!visibleItems.length) {
		return (
			<p>{items.length ? "No cards match these filters." : "No tasks yet."}</p>
		);
	}
	return (
		<ul
			data-testid="list-view"
			className="divide-y divide-line rounded-lg border border-line bg-surface"
		>
			{visibleItems.map((item) => (
				<li key={item.id} className="flex gap-3 px-4 py-3 text-sm">
					<span className="text-muted">{item.key}</span>
					<span>{item.title}</span>
				</li>
			))}
		</ul>
	);
}
