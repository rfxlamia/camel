import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { Input, Select } from "../../shared/ui";
import type { Column } from "../../types";
import type { TrackerProject, WorkItem } from "../tracker";
import type { useBoard } from "./BoardContext";
import { groupUnifiedList, type UnifiedListGroupBy } from "./unifiedListGroups";

type LiveBoard = Pick<
	ReturnType<typeof useBoard>,
	"subscribeCardEvents" | "subscribeTrackerEvents" | "connectionRevision"
>;

function itemDetailPath(item: WorkItem) {
	return item.source === "board"
		? `/board/card/${item.id}`
		: `/tracker/${encodeURIComponent(item.key)}`;
}

export function WorkspaceBoardList(
	props: Omit<Parameters<typeof UnifiedBoardList>[0], "projects">,
) {
	const { project } = useTaskMetadataCatalogs();
	return (
		<UnifiedBoardList
			{...props}
			projects={project.status === "ready" ? project.items : []}
		/>
	);
}

export function UnifiedBoardList({
	workspaceId,
	board,
	filter,
	columns = [],
	projects = [],
}: {
	workspaceId: number;
	board: LiveBoard;
	columns?: readonly Column[];
	projects?: readonly TrackerProject[];
	filter?: (item: WorkItem) => boolean;
}) {
	const [items, setItems] = useState<WorkItem[]>();
	const [query, setQuery] = useState("");
	const [groupBy, setGroupBy] = useState<UnifiedListGroupBy>("column");
	const [failed, setFailed] = useState(false);
	const retryRef = useRef<(() => void) | null>(null);
	const hasAcceptedRows = useRef(false);
	const showToast = useShowToast();
	const { subscribeCardEvents, subscribeTrackerEvents, connectionRevision } =
		board;

	// biome-ignore lint/correctness/useExhaustiveDependencies: A reconnected event stream needs a fresh snapshot.
	useEffect(() => {
		// The caller keys the List by workspace. Each effect and request also
		// has its own lifetime, including reconnects within one workspace.
		let latestRequest = 0;
		let active = true;
		const reload = async () => {
			if (!active) return;
			const request = ++latestRequest;
			setFailed(false);
			try {
				const rows = await api.listWorkItems(workspaceId);
				if (request !== latestRequest) return;
				hasAcceptedRows.current = true;
				setItems(rows);
			} catch {
				if (request !== latestRequest) return;
				if (hasAcceptedRows.current)
					showToast("Couldn't refresh tasks.", "error");
				else setFailed(true);
			}
		};
		const unsubscribeCards = subscribeCardEvents(() => void reload());
		const unsubscribeTracker = subscribeTrackerEvents(() => void reload());
		retryRef.current = () => void reload();
		void reload();
		return () => {
			active = false;
			retryRef.current = null;
			latestRequest++;
			unsubscribeCards();
			unsubscribeTracker();
		};
	}, [
		workspaceId,
		subscribeCardEvents,
		subscribeTrackerEvents,
		connectionRevision,
		showToast,
	]);

	if (!items) {
		return failed ? (
			<div className="space-y-2">
				<p role="alert">Couldn't load tasks.</p>
				<button
					type="button"
					className="rounded-field border border-line px-3 py-2 text-sm focus-visible:outline-focus"
					onClick={() => retryRef.current?.()}
				>
					Retry
				</button>
			</div>
		) : (
			<p role="status">Loading tasks…</p>
		);
	}
	const search = query.trim().toLowerCase();
	const visibleItems = items.filter(
		(item) =>
			(!filter || filter(item)) &&
			(!search ||
				item.title.toLowerCase().includes(search) ||
				item.key.toLowerCase().includes(search)),
	);
	const groups = groupUnifiedList(visibleItems, groupBy, columns, projects);
	return (
		<div data-testid="list-view" className="space-y-4">
			<div className="flex flex-wrap gap-2">
				<Input
					variant="toolbar"
					type="search"
					aria-label="Search tasks"
					placeholder="Search tasks…"
					value={query}
					onChange={(event) => setQuery(event.currentTarget.value)}
				/>
				<Select
					variant="toolbar"
					aria-label="Group by"
					value={groupBy}
					onChange={(event) =>
						setGroupBy(event.currentTarget.value as UnifiedListGroupBy)
					}
				>
					<option value="column">Column</option>
					<option value="status">Status</option>
					<option value="project">Project</option>
					<option value="priority">Priority</option>
				</Select>
			</div>
			{groups.length === 0 && (
				<p>
					{search
						? "No tasks match your search."
						: items.length
							? "No cards match these filters."
							: "No tasks yet."}
				</p>
			)}
			{groups.map((group) => (
				<section
					key={group.id ?? "unassigned"}
					className="rounded-lg border border-line bg-surface"
				>
					<h2 className="border-b border-line px-4 py-3 text-sm font-semibold">
						{group.name}
					</h2>
					<ul className="divide-y divide-line">
						{group.items.map((item) => (
							<li key={item.id}>
								<Link
									to={itemDetailPath(item)}
									className="flex gap-3 px-4 py-3 text-sm hover:bg-subtle focus-visible:outline-focus"
								>
									<span className="text-muted">{item.key}</span>
									<span>{item.title}</span>
								</Link>
							</li>
						))}
					</ul>
				</section>
			))}
		</div>
	);
}
