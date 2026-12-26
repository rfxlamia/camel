import { useCallback, useMemo, useRef, useState } from "react";
import { Outlet, useMatch, useNavigate } from "react-router";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { Card, WorkItem } from "../../types";
import {
	type EpicFilter,
	matchesEpic,
	matchesSprint,
	type SprintFilter,
} from "../tracker";
import { BoardActiveFilters } from "./BoardActiveFilters";
import type { useBoard } from "./BoardContext";
import { BoardFilterControls } from "./BoardFilterControls";
import { BoardKanban } from "./BoardKanban";
import { BoardProjectCatalogSync } from "./BoardProjectCatalogSync";
import BoardTimelinePanel from "./BoardTimelinePanel";
import { BoardToolbar } from "./BoardToolbar";
import { filterColumnCards } from "./boardCardFilters";
import { type TimelineTask, unplacedTimelineTask } from "./boardTimelineModel";
import type { CardSaveHandler } from "./CardView";
import { BoardGapWarning } from "./ColumnGapWarning";
import { columnsOfTasks, columnTasks } from "./columnTasks";
import { WorkspaceBoardList } from "./UnifiedBoardList";
import { useBoardDragInteractions } from "./useBoardDragInteractions";
import { useBoardFilterState } from "./useBoardFilterState";
import { useBoardPageActions } from "./useBoardPageActions";
import { useProjectColumns } from "./useProjectColumns";
import { useUnplacedTasks } from "./useUnplacedTasks";
import { useWorkspaceSprints } from "./useWorkspaceSprints";

export function BoardPageSurface({
	board,
	project,
}: {
	board: ReturnType<typeof useBoard>;
	/** Limits the page to one project's Board (#480); omit for workspace Tasks. */
	project?: {
		id: number;
		/** Whether the viewer may change the project's columns (#472). */
		canManage?: boolean;
		/** Shows only this Epic's tasks, or those without one (#475). */
		epic?: EpicFilter | null;
		/** Shows only this sprint's tasks, or those without one (#409). */
		sprint?: SprintFilter | null;
		/** The project's tasks that have no column. */
		unplaced: readonly WorkItem[];
	};
}) {
	const { columns, loadError, saveCard, showSubtasks, setShowSubtasks } = board;
	// saveCard's identity follows `columns`; a stable wrapper keeps memoized
	// columns and cards from re-rendering on every board refresh.
	const saveCardRef = useRef(saveCard);
	saveCardRef.current = saveCard;
	const onSaveCard = useCallback<CardSaveHandler>(
		(id, patch) => saveCardRef.current(id, patch),
		[],
	);
	const {
		activeWorkspaceId,
		activeWorkspace,
		boardViewMode: workspaceViewMode,
		setBoardViewMode,
	} = useWorkspace();
	// The project page has its own view switch, so its Board neither reads nor
	// changes the view remembered for workspace Tasks.
	const boardViewMode = project ? "board" : workspaceViewMode;
	const projectId = project?.id;
	const epic = project?.epic;
	const sprint = project?.sprint;
	const scope = useMemo(
		() =>
			projectId === undefined
				? undefined
				: (card: Card) =>
						card.projectId === projectId &&
						matchesEpic(card, epic) &&
						matchesSprint(card, sprint),
		[projectId, epic, sprint],
	);
	const [listTools, setListTools] = useState<HTMLDivElement | null>(null);
	const { filters, setFilters, cardFilter } = useBoardFilterState(
		activeWorkspaceId,
		activeWorkspace?.timezone,
	);
	// A project's own Board gets its sprint from the page's filter.
	const sprints = useWorkspaceSprints(
		project ? null : activeWorkspaceId,
		board,
	);
	// List loads its own rows, those without a column too.
	const workspaceUnplaced = useUnplacedTasks(
		project || boardViewMode === "list" ? null : activeWorkspaceId,
		board,
	);
	const unplaced = project?.unplaced ?? workspaceUnplaced;
	const visibleUnplaced = cardFilter ? unplaced.filter(cardFilter) : unplaced;
	// An empty Board is not a "no match": it needs at least one card.
	const noMatches = useMemo(() => {
		if (!cardFilter || !columns) return false;
		const all = columns.flatMap((column) =>
			boardViewMode === "board" ? column.cards : columnTasks(column),
		);
		const cards = scope ? all.filter(scope) : all;
		return (
			cards.length + unplaced.length > 0 &&
			!cards.some(cardFilter) &&
			visibleUnplaced.length === 0
		);
	}, [columns, cardFilter, scope, unplaced, visibleUnplaced, boardViewMode]);
	const filterTriggerRef = useRef<HTMLButtonElement>(null);
	// Filters apply to every view; Kanban filters in ColumnView to keep DnD whole.
	const viewColumns = useMemo(
		() =>
			columns
				? filterColumnCards(columnsOfTasks(columns), cardFilter)
				: columns,
		[columns, cardFilter],
	);
	const hasColumns = !loadError && Boolean(columns?.length);
	const showFilters =
		hasColumns ||
		(!loadError && unplaced.length > 0) ||
		(boardViewMode === "list" && activeWorkspaceId !== null);
	const hasBoardColumns = boardViewMode === "board" && hasColumns;
	const showToast = useShowToast();
	const navigate = useNavigate();
	const cardDetailOpen = useMatch("/board/card/:cardId") !== null;
	const [createTarget, setCreateTarget] = useState<{
		workspaceId: number;
		columnId: number;
	} | null>(null);
	const consumeCreateTarget = useCallback(() => setCreateTarget(null), []);
	const onNewTask = (columnId: number) => {
		if (activeWorkspaceId === null) return;
		setCreateTarget({ workspaceId: activeWorkspaceId, columnId });
		if (boardViewMode !== "board") setBoardViewMode("board");
	};
	const onOpenCard = useCallback(
		(card: TimelineTask) =>
			navigate(
				// The Board's own page is for cards, so not without a column (#490).
				(projectId !== undefined ||
					card.parent ||
					card.columnId === undefined) &&
					card.key
					? `/tracker/${encodeURIComponent(card.key)}`
					: `/board/card/${card.id}`,
			),
		[navigate, projectId],
	);
	const drag = useBoardDragInteractions({
		activeWorkspaceId,
		board,
		showToast,
	});
	const actions = useBoardPageActions({
		activeWorkspaceId,
		board,
		showToast,
		projectId,
		epicId: typeof epic === "number" ? epic : undefined,
		sprintId: typeof sprint === "number" ? sprint : undefined,
	});
	const onSetUpColumns = () => {
		setBoardViewMode("board");
		navigate("/board");
	};
	const settingsReadOnly = useProjectColumns(board, project);
	return (
		<div className="flex h-full flex-col">
			<TaskMetadataCatalogProvider workspaceId={activeWorkspaceId}>
				<BoardProjectCatalogSync
					board={board}
					filters={filters}
					sprints={sprints}
					onChange={setFilters}
					focusAfterDropRef={filterTriggerRef}
				/>
				{activeWorkspaceId !== null && (
					<BoardToolbar
						listTools={
							boardViewMode === "list" ? <div ref={setListTools} /> : null
						}
						columns={columns}
						boardViewMode={boardViewMode}
						setBoardViewMode={project ? undefined : setBoardViewMode}
						onNewTask={
							activeWorkspaceId !== null && !cardDetailOpen && !loadError
								? onNewTask
								: undefined
						}
						subtasks={
							hasBoardColumns
								? { show: showSubtasks, onChange: setShowSubtasks }
								: undefined
						}
						filters={
							showFilters && (
								<BoardFilterControls
									filters={filters}
									onChange={setFilters}
									triggerRef={filterTriggerRef}
									hideProject={project !== undefined}
									sprints={sprints.options}
								/>
							)
						}
					/>
				)}
				{showFilters && (
					<BoardActiveFilters
						filters={filters}
						onChange={setFilters}
						noMatches={boardViewMode !== "list" && noMatches}
						focusAfterClearRef={filterTriggerRef}
						sprints={sprints.options}
					/>
				)}

				{hasBoardColumns && columns && (
					<BoardGapWarning
						columns={columns}
						onUpdateColumn={actions.onUpdateColumn}
						inheritingProject={project !== undefined && !columns[0].projectId}
						readOnly={settingsReadOnly !== undefined}
						onSetUpColumns={onSetUpColumns}
					/>
				)}

				<div
					className={`relative flex-1 overflow-x-auto p-6 ${hasBoardColumns ? "min-h-0 overflow-y-hidden scrollbar-none" : ""}`}
				>
					{boardViewMode !== "list" && loadError && (
						<div className="mx-auto max-w-md rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900">
							Couldn't load the board. Check that the server is running, then
							refresh.
						</div>
					)}
					{boardViewMode !== "list" && !loadError && columns === null && (
						<p className="text-sm text-neutral-500">Loading board...</p>
					)}
					{!loadError && columns && boardViewMode === "board" && (
						<BoardKanban
							columns={columns}
							drag={drag}
							actions={actions}
							scope={scope}
							cardFilter={cardFilter}
							unplaced={visibleUnplaced}
							onOpenCard={onOpenCard}
							onSaveCard={onSaveCard}
							createColumnId={
								createTarget?.workspaceId === activeWorkspaceId
									? createTarget?.columnId
									: undefined
							}
							onCreateOpened={consumeCreateTarget}
							onSetUpColumns={project ? onSetUpColumns : undefined}
							settingsReadOnly={settingsReadOnly}
						/>
					)}
					{activeWorkspaceId !== null && boardViewMode === "list" && (
						<WorkspaceBoardList
							toolbar={listTools}
							key={activeWorkspaceId}
							workspaceId={activeWorkspaceId}
							board={board}
							columns={columns ?? []}
							filter={cardFilter}
							onColumnChange={drag.changeColumn}
						/>
					)}
					{!loadError && viewColumns && boardViewMode === "timeline" && (
						<BoardTimelinePanel
							columns={viewColumns}
							unplaced={visibleUnplaced.map(unplacedTimelineTask)}
							onOpenCard={onOpenCard}
							saveCard={onSaveCard}
						/>
					)}
				</div>
			</TaskMetadataCatalogProvider>

			{/* Context panel route (/board/card/:id) renders here. */}
			<Outlet />
		</div>
	);
}
