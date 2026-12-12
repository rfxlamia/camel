import { closestCorners, DndContext, DragOverlay } from "@dnd-kit/core";
import { Columns3 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Outlet, useMatch, useNavigate } from "react-router";
import EmptyState from "../../shared/EmptyState";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { Card } from "../../types";
import { AddColumn } from "./AddColumn";
import type { useBoard } from "./BoardContext";
import BoardTimelinePanel from "./BoardTimelinePanel";
import { BoardToolbar } from "./BoardToolbar";
import { CardBody, type CardSaveHandler } from "./CardView";
import ColumnView from "./ColumnView";
import ListView from "./ListView";
import TemplatePicker from "./TemplatePicker";
import TrashZone from "./TrashZone";
import { WORKSPACE_TEMPLATES } from "./templates";
import { useBoardDragInteractions } from "./useBoardDragInteractions";
import { useBoardPageActions } from "./useBoardPageActions";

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
	const { activeWorkspaceId, boardViewMode, setBoardViewMode } = useWorkspace();
	const hasBoardColumns =
		boardViewMode === "board" && !loadError && Boolean(columns?.length);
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
			{columns !== null && (
				<BoardToolbar
					columns={columns}
					boardViewMode={boardViewMode}
					setBoardViewMode={setBoardViewMode}
					onNewTask={
						activeWorkspaceId !== null && !cardDetailOpen && !loadError
							? onNewTask
							: undefined
					}
				/>
			)}

			<div
				className={`relative flex-1 overflow-x-auto p-6 ${hasBoardColumns ? "min-h-0 overflow-y-hidden scrollbar-none" : ""}`}
			>
				{loadError && (
					<div className="mx-auto max-w-md rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900">
						Couldn't load the board. Check that the server is running, then
						refresh.
					</div>
				)}
				{!loadError && columns === null && (
					<p className="text-sm text-neutral-500">Loading board...</p>
				)}
				{!loadError && columns && boardViewMode === "board" && (
					<DndContext
						sensors={sensors}
						collisionDetection={closestCorners}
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
							<TaskMetadataCatalogProvider workspaceId={activeWorkspaceId}>
								<div className="flex h-full items-start gap-5 pb-2">
									{columns.map((column, i) => (
										<div
											key={column.id}
											className="flex max-h-full animate-rise-in shrink-0 flex-col"
											style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
										>
											<ColumnView
												column={column}
												onOpenCard={onOpenCard}
												onSaveCard={onSaveCard}
												onAddCard={onAddCard}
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
							</TaskMetadataCatalogProvider>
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
				{!loadError && columns !== null && boardViewMode === "list" && (
					<ListView
						columns={columns}
						onOpenCard={onOpenCard}
						onColumnChange={(card, toColumnId) =>
							void changeColumn(card, toColumnId)
						}
					/>
				)}
				{!loadError && columns !== null && boardViewMode === "timeline" && (
					<BoardTimelinePanel
						columns={columns}
						onOpenCard={onOpenCard}
						saveCard={onSaveCard}
					/>
				)}
			</div>

			{/* Context panel route (/board/card/:id) renders here. */}
			<Outlet />
		</div>
	);
}
