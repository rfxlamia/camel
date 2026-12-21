import {
	type CollisionDetection,
	DndContext,
	DragOverlay,
} from "@dnd-kit/core";
import { Columns3 } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Outlet, useMatch, useNavigate } from "react-router";
import EmptyState from "../../shared/EmptyState";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { Card } from "../../types";
import { AddColumn } from "./AddColumn";
import { BoardActiveFilters } from "./BoardActiveFilters";
import type { useBoard } from "./BoardContext";
import { BoardFilterControls } from "./BoardFilterControls";
import BoardTimelinePanel from "./BoardTimelinePanel";
import { BoardToolbar } from "./BoardToolbar";
import {
	type BoardCardFilters,
	cardMatchesBoardFilters,
	dueThisWeekWindow,
	EMPTY_BOARD_FILTERS,
	filterColumnCards,
	hasActiveBoardFilters,
} from "./boardCardFilters";
import { boardCollisionDetection } from "./boardCollisionDetection";
import { cardIdFrom, findColumnOfCard } from "./boardPageUtils";
import { CardBody, type CardSaveHandler } from "./CardView";
import ColumnView from "./ColumnView";
import TemplatePicker from "./TemplatePicker";
import TrashZone from "./TrashZone";
import { taskBacklog } from "./taskBacklog";
import { WORKSPACE_TEMPLATES } from "./templates";
import { WorkspaceBoardList } from "./UnifiedBoardList";
import { useBoardDragInteractions } from "./useBoardDragInteractions";
import { useBoardPageActions } from "./useBoardPageActions";
import { useWorkspaceToday } from "./useWorkspaceToday";

export function BoardPageSurface({
	board,
}: {
	board: ReturnType<typeof useBoard>;
}) {
	const { columns, loadError, saveCard } = board;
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
		boardViewMode,
		setBoardViewMode,
	} = useWorkspace();
	// Filter ids belong to one workspace, so another workspace starts unfiltered.
	const [listTools, setListTools] = useState<HTMLDivElement | null>(null);
	const [filterState, setFilterState] = useState({
		workspaceId: activeWorkspaceId,
		filters: EMPTY_BOARD_FILTERS,
	});
	const filters =
		filterState.workspaceId === activeWorkspaceId
			? filterState.filters
			: EMPTY_BOARD_FILTERS;
	const setFilters = (next: BoardCardFilters) =>
		setFilterState({ workspaceId: activeWorkspaceId, filters: next });
	const timezone = activeWorkspace?.timezone;
	const today = useWorkspaceToday(timezone, filters.dueThisWeek);
	const cardFilter = useMemo(() => {
		if (!hasActiveBoardFilters(filters)) return undefined;
		const week =
			today === null ? null : dueThisWeekWindow(new Date(), timezone);
		return (card: Parameters<typeof cardMatchesBoardFilters>[0]) =>
			cardMatchesBoardFilters(card, filters, week);
	}, [filters, timezone, today]);
	// An empty Board is not a "no match": it needs at least one card.
	const noMatches = useMemo(() => {
		if (!cardFilter || !columns) return false;
		const cards = columns.flatMap((column) => column.cards);
		return cards.length > 0 && !cards.some(cardFilter);
	}, [columns, cardFilter]);
	const filterTriggerRef = useRef<HTMLButtonElement>(null);
	// Filters apply to every view; Kanban filters in ColumnView to keep DnD whole.
	const viewColumns = useMemo(
		() => (columns ? filterColumnCards(columns, cardFilter) : columns),
		[columns, cardFilter],
	);
	const backlog = taskBacklog(columns ?? []);
	const hasColumns = !loadError && Boolean(columns?.length);
	const showFilters =
		hasColumns || (boardViewMode === "list" && activeWorkspaceId !== null);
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
		(card: Card) => navigate(`/board/card/${card.id}`),
		[navigate],
	);
	const {
		activeCard,
		changeColumn,
		onDragEnd,
		onDragOver,
		onDragStart,
		revert,
		sensors,
		setActiveCard,
	} = useBoardDragInteractions({ activeWorkspaceId, board, showToast });
	// The card's column comes from board state: its own droppable can be
	// missing, e.g. while it sits hidden in a collapsed Done stack (#287).
	const collisionDetection = useCallback<CollisionDetection>(
		(args) =>
			boardCollisionDetection(
				args,
				columns
					? findColumnOfCard(columns, cardIdFrom(args.active.id) ?? -1)?.id
					: undefined,
			),
		[columns],
	);
	const {
		onAddCard,
		onAddColumn,
		onApplyTemplate,
		onDeleteColumn,
		onStartBlank,
		onUpdateColumn,
		pickerState,
		startBlank,
	} = useBoardPageActions({ activeWorkspaceId, board, showToast });
	return (
		<div className="flex h-full flex-col">
			<TaskMetadataCatalogProvider workspaceId={activeWorkspaceId}>
				{activeWorkspaceId !== null && (
					<BoardToolbar
						listTools={
							boardViewMode === "list" ? <div ref={setListTools} /> : null
						}
						columns={columns}
						boardViewMode={boardViewMode}
						setBoardViewMode={setBoardViewMode}
						onNewTask={
							activeWorkspaceId !== null && !cardDetailOpen && !loadError
								? onNewTask
								: undefined
						}
						filters={
							showFilters && (
								<BoardFilterControls
									filters={filters}
									onChange={setFilters}
									triggerRef={filterTriggerRef}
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
						<DndContext
							sensors={sensors}
							collisionDetection={collisionDetection}
							onDragStart={onDragStart}
							onDragOver={onDragOver}
							onDragEnd={onDragEnd}
							onDragCancel={() => {
								setActiveCard(null);
								revert();
							}}
						>
							{columns.length === 0 ? (
								<div className="flex h-full items-center justify-center">
									{startBlank ? (
										<EmptyState
											icon={Columns3}
											title="Start your board"
											description="Use columns for stages like To do, In progress, and Done. Add a column to get started."
											action={<AddColumn onAddColumn={onAddColumn} />}
										/>
									) : (
										<TemplatePicker
											templates={WORKSPACE_TEMPLATES}
											state={pickerState}
											onApply={onApplyTemplate}
											onStartBlank={onStartBlank}
										/>
									)}
								</div>
							) : (
								<div className="flex h-full items-start gap-5 pb-2">
									{columns.map((column, i) => (
										<div
											key={column.id}
											className="flex max-h-full animate-rise-in shrink-0 flex-col"
											style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
										>
											<ColumnView
												backlog={backlog}
												column={column}
												onOpenCard={onOpenCard}
												onSaveCard={onSaveCard}
												onAddCard={onAddCard}
												cardFilter={cardFilter}
												onOpenRequested={
													createTarget?.workspaceId === activeWorkspaceId &&
													createTarget?.columnId === column.id
														? consumeCreateTarget
														: undefined
												}
												onUpdateColumn={onUpdateColumn}
												onDeleteColumn={onDeleteColumn}
											/>
										</div>
									))}
									<AddColumn onAddColumn={onAddColumn} />
								</div>
							)}
							<DragOverlay>
								{activeCard && (
									<div className="rotate-2 cursor-grabbing rounded-lg border border-neutral-200 bg-white py-2.5 pr-3 pl-3.5 shadow-md ring-1 ring-primary-600/10">
										<CardBody card={activeCard} />
									</div>
								)}
							</DragOverlay>
							<TrashZone visible={activeCard !== null} />
						</DndContext>
					)}
					{activeWorkspaceId !== null && boardViewMode === "list" && (
						<WorkspaceBoardList
							toolbar={listTools}
							key={activeWorkspaceId}
							workspaceId={activeWorkspaceId}
							board={board}
							columns={columns ?? []}
							filter={cardFilter}
							onColumnChange={changeColumn}
						/>
					)}
					{!loadError && viewColumns && boardViewMode === "timeline" && (
						<BoardTimelinePanel
							columns={viewColumns}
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
