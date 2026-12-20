import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { Input, Select } from "../../shared/ui";
import type { Card, Column } from "../../types";
import {
	TrackerCreateModal,
	type TrackerProject,
	type TrackerVocabulary,
	type WorkItem,
} from "../tracker";
import type { useBoard } from "./BoardContext";
import { ListColumnPicker } from "./ListColumnPicker";
import {
	type UnifiedListCatalogs,
	UnifiedListMetadata,
} from "./UnifiedListMetadata";
import { groupUnifiedList, type UnifiedListGroupBy } from "./unifiedListGroups";
import { useUnifiedListMetadata } from "./useUnifiedListMetadata";

type LiveBoard = Pick<
	ReturnType<typeof useBoard>,
	"subscribeCardEvents" | "subscribeTrackerEvents" | "connectionRevision"
> &
	Partial<Pick<ReturnType<typeof useBoard>, "refreshTick">>;

function itemDetailPath(item: WorkItem) {
	return item.source === "board"
		? `/board/card/${item.id}`
		: `/tracker/${encodeURIComponent(item.key)}`;
}

export function WorkspaceBoardList(
	props: Omit<
		Parameters<typeof UnifiedBoardList>[0],
		"projects" | "statuses" | "priorities" | "labels" | "members"
	>,
) {
	const { project, status, priority, label, assignee } =
		useTaskMetadataCatalogs();
	return (
		<UnifiedBoardList
			{...props}
			projects={project.status === "ready" ? project.items : []}
			statuses={status.status === "ready" ? status.items : []}
			priorities={priority.status === "ready" ? priority.items : []}
			labels={label.status === "ready" ? label.items : []}
			members={assignee.status === "ready" ? assignee.items : []}
		/>
	);
}

export function UnifiedBoardList({
	workspaceId,
	board,
	filter,
	onColumnChange,
	columns = [],
	projects = [],
	statuses = [],
	priorities = [],
	labels,
	members,
}: {
	workspaceId: number;
	board: LiveBoard;
	columns?: readonly Column[];
	projects?: readonly TrackerProject[];
	statuses?: TrackerVocabulary[];
	priorities?: TrackerVocabulary[];
	labels?: UnifiedListCatalogs["labels"];
	members?: UnifiedListCatalogs["members"];
	onColumnChange?: (card: Card, columnId: number) => void;
	filter?: (item: WorkItem) => boolean;
}) {
	const [createProjectId, setCreateProjectId] = useState<number>();
	const [query, setQuery] = useState("");
	const [groupBy, setGroupBy] = useState<UnifiedListGroupBy>("column");
	const [failed, setFailed] = useState(false);
	const retryRef = useRef<(() => Promise<boolean>) | null>(null);
	const hasAcceptedRows = useRef(false);
	const showToast = useShowToast();
	const catalogs = { projects: [...projects], priorities, labels, members };
	const { items, pendingKeys, acceptRows, changes } = useUnifiedListMetadata(
		workspaceId,
		catalogs,
		statuses,
		showToast,
		() => retryRef.current?.() ?? Promise.resolve(false),
	);
	const {
		subscribeCardEvents,
		subscribeTrackerEvents,
		connectionRevision,
		refreshTick,
	} = board;

	// biome-ignore lint/correctness/useExhaustiveDependencies: A reconnected event stream needs a fresh snapshot.
	useEffect(() => {
		// The caller keys the List by workspace. Each effect and request also
		// has its own lifetime, including reconnects within one workspace.
		let latestRequest = 0;
		let active = true;
		const reload = async () => {
			if (!active) return false;
			const request = ++latestRequest;
			const pending = pendingKeys();
			setFailed(false);
			try {
				const rows = await api.listWorkItems(workspaceId);
				if (request !== latestRequest) return false;
				hasAcceptedRows.current = true;
				acceptRows(rows, pending);
				return true;
			} catch {
				if (request !== latestRequest) return false;
				if (hasAcceptedRows.current)
					showToast("Couldn't refresh tasks.", "error");
				else setFailed(true);
				return false;
			}
		};
		const unsubscribeCards = subscribeCardEvents(() => void reload());
		const unsubscribeTracker = subscribeTrackerEvents(() => void reload());
		retryRef.current = reload;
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
		acceptRows,
		pendingKeys,
		subscribeCardEvents,
		subscribeTrackerEvents,
		connectionRevision,
		showToast,
	]);

	const previousRefreshTick = useRef(refreshTick);
	useEffect(() => {
		if (previousRefreshTick.current === refreshTick) return;
		previousRefreshTick.current = refreshTick;
		retryRef.current?.();
	}, [refreshTick]);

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
	const placements = new Map(
		columns.flatMap((column) =>
			column.cards.map((card) => [card.id, { card, column }] as const),
		),
	);
	const visibleItems = items
		.map((item) => {
			const placement =
				item.source === "board" ? placements.get(item.id) : undefined;
			return placement && placement.card.version >= item.version
				? {
						...item,
						columnId: placement.column.id,
						columnName: placement.column.title,
					}
				: item;
		})
		.filter(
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
					<div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
						<h2 className="text-sm font-semibold">{group.name}</h2>
						{groupBy === "project" && group.id !== null && (
							<button
								type="button"
								className="rounded-field px-2 py-1 text-sm hover:bg-subtle focus-visible:outline-focus"
								onClick={() => setCreateProjectId(group.id ?? undefined)}
							>
								New task
							</button>
						)}
					</div>
					<ul className="divide-y divide-line">
						{group.items.map((item) => {
							const placement =
								item.source === "board" ? placements.get(item.id) : undefined;
							return (
								<li key={item.id} className="flex items-center gap-2">
									{placement &&
										placement.card.version >= item.version &&
										onColumnChange && (
											<div className="pl-3">
												<ListColumnPicker
													card={placement.card}
													currentColumn={placement.column}
													columns={columns}
													onColumnChange={onColumnChange}
												/>
											</div>
										)}
									<Link
										to={itemDetailPath(item)}
										className="flex grow gap-3 px-4 py-3 text-sm hover:bg-subtle focus-visible:outline-focus"
									>
										<span className="text-muted">{item.key}</span>
										<span>{item.title}</span>
									</Link>
									<UnifiedListMetadata
										item={item}
										catalogs={catalogs}
										statuses={statuses}
										changes={changes}
									/>
								</li>
							);
						})}
					</ul>
				</section>
			))}
			{createProjectId !== undefined && (
				<TrackerCreateModal
					workspaceId={workspaceId}
					statuses={statuses}
					priorities={priorities}
					defaultProjectId={createProjectId}
					onClose={() => setCreateProjectId(undefined)}
					onCreated={() => retryRef.current?.()}
				/>
			)}
		</div>
	);
}
