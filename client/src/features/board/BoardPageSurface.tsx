import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Outlet, useMatch } from "react-router";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { taskPath, useOpenTask } from "../../shared/taskLink";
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
import { type TimelineTask, unplacedTimelineTask } from "./boardTimelineModel";
import type { CardSaveHandler } from "./CardView";
import { BoardGapWarning } from "./ColumnGapWarning";
import { useViewColumns } from "./guestViews";
import { WorkspaceBoardList } from "./UnifiedBoardList";
import { useBoardDragInteractions } from "./useBoardDragInteractions";
import { useBoardFilterState } from "./useBoardFilterState";
import { useBoardPageActions } from "./useBoardPageActions";
import { useNoMatches } from "./useNoMatches";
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
		toolbarTarget?: HTMLDivElement | null;
		epicPicker?: ReactNode;
		sprintPicker?: ReactNode;
		activeEpic?: { name: string; clear: () => void };
		epic?: EpicFilter | null;
		newTaskEpicId?: number;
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
	const guests = useMemo(
		() => (scope ? board.guests?.filter(scope) : board.guests) ?? [],
		[board.guests, scope],
	);
	const noMatches = useNoMatches({
		columns,
		cardFilter,
		scope,
		unplaced,
		visibleUnplaced,
		guests,
		boardViewMode,
	});
	const filterTriggerRef = useRef<HTMLButtonElement>(null);
	// Filters apply to every view; Kanban filters in ColumnView to keep DnD whole.
	const viewColumns = useViewColumns(
		columns,
		board.guestColumns,
		guests,
		cardFilter,
	);
	const hasColumns = !loadError && Boolean(columns?.length);
	const showFilters =
		Boolean(project?.epicPicker || project?.sprintPicker) ||
		hasColumns ||
		(!loadError && (unplaced.length > 0 || guests.length > 0)) ||
		(boardViewMode === "list" && activeWorkspaceId !== null);
	const hasBoardColumns = boardViewMode === "board" && hasColumns;
	const showToast = useShowToast();
	const goTo = useOpenTask();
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
			goTo(
				// The Board's own page is for cards, so not without a column (#490).
				(projectId !== undefined ||
					card.parent ||
					card.columnId === undefined) &&
					card.key
					? taskPath(card.key)
					: `/board/card/${card.id}`,
			),
		[goTo, projectId],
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
		epicId: project?.newTaskEpicId,
		sprintId: typeof sprint === "number" ? sprint : undefined,
	});
	const onSetUpColumns = () => {
		setBoardViewMode("board");
		goTo("/board");
	};
	const toolbar =
		activeWorkspaceId !== null ? (
			<BoardToolbar
				embedded={!!project?.toolbarTarget}
				listTools={boardViewMode === "list" ? <div ref={setListTools} /> : null}
				columns={columns}
				boardViewMode={boardViewMode}
				setBoardViewMode={project ? undefined : setBoardViewMode}
				onNewTask={
					activeWorkspaceId !== null && !cardDetailOpen && !loadError
						? onNewTask
						: undefined
				}
				filters={
					showFilters && (
						<>
							<BoardFilterControls
								epicPicker={project?.epicPicker}
								epicActive={!!project?.activeEpic}
								subtasks={
									hasBoardColumns
										? { show: showSubtasks, onChange: setShowSubtasks }
										: undefined
								}
								filters={filters}
								onChange={setFilters}
								triggerRef={filterTriggerRef}
								hideProject={project !== undefined}
								sprints={sprints.options}
							/>
							{project?.sprintPicker}
						</>
					)
				}
			/>
		) : null;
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
				{project?.toolbarTarget
					? createPortal(toolbar, project.toolbarTarget)
					: toolbar}
				{showFilters && (
					<BoardActiveFilters
						activeEpic={project?.activeEpic}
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
							guests={board.guests}
							guestColumns={board.guestColumns}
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
