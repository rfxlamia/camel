import {
	type CollisionDetection,
	DndContext,
	DragOverlay,
} from "@dnd-kit/core";
import { Columns3 } from "lucide-react";
import { useCallback, useMemo, useRef } from "react";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import type { Card, Column, WorkItem } from "../../types";
import { AddColumn } from "./AddColumn";
import { BoardUnplacedGroup } from "./BoardUnplacedGroup";
import { boardCollisionDetection } from "./boardCollisionDetection";
import { cardIdFrom, findColumnOfCard } from "./boardPageUtils";
import type { GuestColumn } from "./boardTypes";
import { CardBody, type CardSaveHandler } from "./CardView";
import ColumnView from "./ColumnView";
import { columnLocks } from "./columnLocks";
import { GuestCardList } from "./GuestCardList";
import { placeGuests } from "./guestCards";
import TemplatePicker from "./TemplatePicker";
import TrashZone from "./TrashZone";
import { taskBacklog } from "./taskBacklog";
import { WORKSPACE_TEMPLATES } from "./templates";
import type { useBoardDragInteractions } from "./useBoardDragInteractions";
import type { useBoardPageActions } from "./useBoardPageActions";

/** The Board view: draggable columns of cards, or the first-run setup. */
export function BoardKanban({
	columns,
	drag,
	actions,
	scope,
	cardFilter,
	unplaced = [],
	onOpenCard,
	onSaveCard,
	createColumnId,
	onCreateOpened,
	onSetUpColumns,
	settingsReadOnly,
	guests = [],
	guestColumns = [],
}: {
	/** Cards of customized projects, and their own columns (#472). */
	guests?: readonly Card[];
	guestColumns?: readonly GuestColumn[];
	/** The whole Board; dragging needs the hidden cards to place one. */
	columns: Column[];
	drag: ReturnType<typeof useBoardDragInteractions>;
	actions: ReturnType<typeof useBoardPageActions>;
	/** Keeps one project's cards (#480); omit on workspace Tasks. */
	scope?: (card: Card) => boolean;
	cardFilter?: (card: Card) => boolean;
	/** The tasks without a column (#480, #490), already filtered. */
	unplaced?: readonly WorkItem[];
	onOpenCard: (card: Card) => void;
	onSaveCard: CardSaveHandler;
	/** The column whose composer New task asked to open. */
	createColumnId?: number;
	onCreateOpened: () => void;
	/**
	 * Set on a project Board (#480): with no columns it offers only this way to
	 * where the workspace's are set up.
	 */
	onSetUpColumns?: () => void;
	/** Why the column settings can only be looked at (#472). */
	settingsReadOnly?: string;
}) {
	const {
		activeCard,
		onDragEnd,
		onDragOver,
		onDragStart,
		revert,
		sensors,
		setActiveCard,
	} = drag;
	const {
		onAddCard,
		onAddColumn,
		onApplyTemplate,
		onDeleteColumn,
		onStartBlank,
		onUpdateColumn,
		pickerState,
		startBlank,
	} = actions;
	const backlog = taskBacklog(columns);
	const placed = useMemo(
		() => placeGuests(columns, guestColumns, guests),
		[columns, guestColumns, guests],
	);
	const locks = useMemo(() => columnLocks(columns), [columns]);
	// When the Unplaced group comes or goes, every column shifts, and a card in
	// the air would land in the wrong one. So that waits for the drop (#490).
	const settledUnplaced = useRef(unplaced);
	if (!activeCard) settledUnplaced.current = unplaced;
	const shownUnplaced = settledUnplaced.current;
	// The card's column comes from board state: its own droppable can be
	// missing, e.g. while it sits hidden in a collapsed Done stack (#287).
	const collisionDetection = useCallback<CollisionDetection>(
		(args) =>
			boardCollisionDetection(
				args,
				findColumnOfCard(columns, cardIdFrom(args.active.id) ?? -1)?.id,
			),
		[columns],
	);

	// Statuses no workspace column has; only what the Board's filters keep.
	const guestGroups = placed.groups.map(({ status, guests: all }) => {
		const shown = all.filter(
			({ card }) =>
				(!scope || scope(card)) && (!cardFilter || cardFilter(card)),
		);
		if (shown.length === 0) return null;
		return (
			<section
				key={status}
				aria-label={status}
				className="max-h-full w-72 shrink-0 overflow-y-auto rounded-lg border border-neutral-200 bg-neutral-100 p-2.5 scrollbar-none"
			>
				<h2 className="px-1 text-[15px] font-bold text-ink">{status}</h2>
				<GuestCardList
					guests={shown}
					onOpenCard={onOpenCard}
					onSaveCard={onSaveCard}
				/>
			</section>
		);
	});

	return (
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
			{columns.length === 0 && onSetUpColumns ? (
				<div className="flex min-h-full flex-col gap-5 sm:h-full sm:flex-row sm:items-start">
					<BoardUnplacedGroup items={shownUnplaced} />
					<EmptyState
						className="m-auto"
						icon={Columns3}
						title="No columns yet"
						description="Every project uses the workspace's columns. Set them up once in Tasks."
						action={
							<button
								type="button"
								onClick={onSetUpColumns}
								className={`${buttonPrimaryClass} h-9`}
							>
								Set up columns in Tasks
							</button>
						}
					/>
				</div>
			) : columns.length === 0 ? (
				<div
					className={
						shownUnplaced.length > 0
							? "flex min-h-full flex-col gap-5 sm:h-full sm:flex-row sm:items-start"
							: "flex h-full items-center justify-center"
					}
				>
					<BoardUnplacedGroup items={shownUnplaced} />
					{guestGroups}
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
					<BoardUnplacedGroup items={shownUnplaced} />
					{columns.map((column, i) => (
						<div
							key={column.id}
							className="flex max-h-full animate-rise-in shrink-0 flex-col"
							style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
						>
							<ColumnView
								backlog={backlog}
								column={column}
								lock={locks.get(column.id)}
								onOpenCard={onOpenCard}
								onSaveCard={onSaveCard}
								onAddCard={onAddCard}
								scope={scope}
								cardFilter={cardFilter}
								onOpenRequested={
									createColumnId === column.id ? onCreateOpened : undefined
								}
								settingsReadOnly={settingsReadOnly}
								guests={placed.byColumn.get(column.id)}
								onUpdateColumn={onUpdateColumn}
								onDeleteColumn={onDeleteColumn}
							/>
						</div>
					))}
					{guestGroups}
					{!settingsReadOnly && <AddColumn onAddColumn={onAddColumn} />}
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
	);
}
