import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../api";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { Select } from "../../shared/ui";
import type { Card, Column } from "../../types";
import {
	TrackerCreateModal,
	type TrackerProject,
	type TrackerVocabulary,
	type UnifiedListCatalogs,
	UnifiedListRow,
	useLiveItemSubscription,
	type WorkItem,
} from "../tracker";
import type { useBoard } from "./BoardContext";
import { ListColumnPicker } from "./ListColumnPicker";
import { ListGroup } from "./ListGroup";
import { groupUnifiedList, type UnifiedListGroupBy } from "./unifiedListGroups";
import { useUnifiedListMetadata } from "./useUnifiedListMetadata";

type LiveBoard = Pick<
	ReturnType<typeof useBoard>,
	"subscribeCardEvents" | "subscribeTrackerEvents" | "connectionRevision"
> &
	Partial<Pick<ReturnType<typeof useBoard>, "refreshTick" | "listRefreshTick">>;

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
	toolbar,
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
	toolbar?: HTMLElement | null;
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

	const [groupBy, setGroupBy] = useState<UnifiedListGroupBy>("column");
	const [failed, setFailed] = useState(false);
	const retryRef = useRef<(() => Promise<boolean>) | null>(null);
	const hasAcceptedRows = useRef(false);
	const showToast = useShowToast();
	const catalogs = { projects: [...projects], priorities, labels, members };
	const reloadList = useCallback(
		() => retryRef.current?.() ?? Promise.resolve(false),
		[],
	);
	const {
		items,
		pendingKeys,
		acceptRows,
		changes,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
	} = useUnifiedListMetadata(
		workspaceId,
		catalogs,
		statuses,
		showToast,
		reloadList,
	);
	const {
		subscribeCardEvents,
		subscribeTrackerEvents,
		connectionRevision,
		refreshTick,
		listRefreshTick = refreshTick,
	} = board;

	// biome-ignore lint/correctness/useExhaustiveDependencies: A reconnected event stream needs a fresh snapshot.
	useEffect(() => {
		// Ignore responses from superseded loads and workspaces.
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
		retryRef.current = reload;
		void reload();
		return () => {
			active = false;
			retryRef.current = null;
			latestRequest++;
		};
	}, [workspaceId, acceptRows, pendingKeys, connectionRevision, showToast]);

	useLiveItemSubscription({
		workspaceId,
		subscribeCardEvents,
		subscribeTrackerEvents,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
		loadData: reloadList,
	});

	const previousRefreshTick = useRef(listRefreshTick);
	useEffect(() => {
		if (previousRefreshTick.current === listRefreshTick) return;
		previousRefreshTick.current = listRefreshTick;
		retryRef.current?.();
	}, [listRefreshTick]);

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
		.filter((item) => !filter || filter(item));
	const groups = groupUnifiedList(visibleItems, groupBy, columns, projects);
	const grouping = (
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
	);
	return (
		<div
			data-testid="list-view"
			className="@container rounded-xl border border-line bg-white shadow-sm [&>section:first-of-type>div]:rounded-t-xl"
		>
			{toolbar ? createPortal(grouping, toolbar) : grouping}
			{groups.length === 0 && (
				<p className="px-3 py-3">
					{items.length ? "No cards match these filters." : "No tasks yet."}
				</p>
			)}
			{groups.map((group) => (
				<ListGroup
					key={groupBy + ":" + group.id}
					id={group.id}
					name={group.name}
					count={group.items.length}
					column={
						groupBy === "column"
							? columns.find((c) => c.id === group.id)
							: undefined
					}
					action={
						groupBy === "project" &&
						group.id !== null && (
							<button
								type="button"
								className="rounded-field px-2 py-1 text-sm hover:bg-subtle focus-visible:outline-focus"
								onClick={() => setCreateProjectId(group.id ?? undefined)}
							>
								New task
							</button>
						)
					}
				>
					<ul className="divide-y divide-line">
						{group.items.map((item) => {
							const placement =
								item.source === "board" ? placements.get(item.id) : undefined;
							return (
								<li key={item.id} className="flex items-center gap-2">
									<UnifiedListRow
										columnPicker={
											placement &&
											placement.card.version >= item.version &&
											onColumnChange &&
											((
												open: boolean,
												onOpenChange: (open: boolean) => void,
											) => (
												<ListColumnPicker
													card={placement.card}
													currentColumn={placement.column}
													columns={columns}
													onColumnChange={onColumnChange}
													open={open}
													onOpenChange={onOpenChange}
												/>
											))
										}
										item={item}
										catalogs={catalogs}
										statuses={statuses}
										changes={changes}
									/>
								</li>
							);
						})}
					</ul>
				</ListGroup>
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
