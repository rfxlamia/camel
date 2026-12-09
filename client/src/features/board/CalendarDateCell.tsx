import { useDraggable, useDroppable } from "@dnd-kit/core";
import { format, isToday } from "date-fns";
import { isDueOverdue } from "../../shared/boardViewUtils";
import type { Card } from "../../types";
import CalendarConflictNotice from "./CalendarConflictNotice";
import type { CalendarGridCell } from "./calendarGrid";

const MAX_VISIBLE_CHIPS = 2;

function CalendarCardChip({
	card,
	showConflict,
	onOpen,
	onConflictDismiss,
}: {
	card: Card;
	showConflict: boolean;
	onOpen: () => void;
	onConflictDismiss: () => void;
}) {
	const { attributes, listeners, setNodeRef, transform, isDragging } =
		useDraggable({ id: `calendar-card-${card.id}` });

	const style = transform
		? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
		: undefined;

	return (
		<button
			type="button"
			ref={setNodeRef}
			style={style}
			id={`calendar-card-${card.id}`}
			className={`relative min-w-0 truncate rounded bg-primary-100 px-1.5 py-0.5 text-left text-[11px] font-medium text-primary-800 hover:bg-primary-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 ${
				isDragging ? "opacity-50" : ""
			}`}
			{...listeners}
			{...attributes}
			onClick={onOpen}
		>
			{card.title}
			{showConflict && <CalendarConflictNotice onDismiss={onConflictDismiss} />}
		</button>
	);
}

export function CalendarDateCell({
	cell,
	cards,
	hideChips,
	onCellClick,
	conflictCardIds,
	onConflictDismiss,
}: {
	cell: CalendarGridCell;
	cards: Card[];
	hideChips: boolean;
	onCellClick: (iso: string, cards: Card[]) => void;
	conflictCardIds: Set<number>;
	onConflictDismiss: (cardId: number) => void;
}) {
	const { setNodeRef } = useDroppable({ id: `date-${cell.iso}` });

	const visible = hideChips ? [] : cards.slice(0, MAX_VISIBLE_CHIPS);
	const overflow = hideChips ? 0 : cards.length - MAX_VISIBLE_CHIPS;
	const showOverdue = cards.some(isDueOverdue);
	const todayCell = isToday(cell.date);
	const openDay = () => onCellClick(cell.iso, cards);

	return (
		<div
			ref={setNodeRef}
			id={`date-${cell.iso}`}
			data-testid={`date-cell-${cell.iso}`}
			className={`relative flex min-h-24 min-w-0 flex-col border-b border-r border-neutral-200 p-1.5 text-left ${
				cell.inMonth ? "bg-white" : "bg-neutral-50"
			}`}
		>
			{cards.length > 0 && (
				<button
					type="button"
					aria-label={`View tasks for ${format(cell.date, "MMMM d, yyyy")}`}
					onClick={openDay}
					className="absolute inset-0 hover:bg-primary-100/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600"
				/>
			)}
			<span className="pointer-events-none relative mb-1 flex items-center gap-1">
				<span
					className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-medium ${
						todayCell
							? "bg-primary-600 text-white"
							: cell.inMonth
								? "text-neutral-900"
								: "text-neutral-600"
					}`}
				>
					{format(cell.date, "d")}
				</span>
				{showOverdue && (
					<span
						data-testid="overdue-indicator"
						className="h-1.5 w-1.5 rounded-full bg-error-500"
						aria-label="Overdue"
					/>
				)}
			</span>
			<div className="flex flex-col gap-0.5 overflow-hidden">
				{visible.map((card) => (
					<CalendarCardChip
						key={card.id}
						card={card}
						onOpen={openDay}
						showConflict={conflictCardIds.has(card.id)}
						onConflictDismiss={() => onConflictDismiss(card.id)}
					/>
				))}
				{overflow > 0 && (
					<span className="pointer-events-none relative text-[11px] font-medium text-neutral-600">
						+{overflow} more
					</span>
				)}
			</div>
		</div>
	);
}
