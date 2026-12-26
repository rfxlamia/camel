import { useDroppable } from "@dnd-kit/core";
import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Check, Circle, Settings2 } from "lucide-react";
import { memo, useId, useMemo, useRef, useState } from "react";
import type { BoardCreatePayload } from "../../shared/taskCreateContracts";
import type { Card, Column } from "../../types";
import { wipStatus } from "../../types";
import AddCard from "./AddCard";
import type { ColumnPatch } from "./boardTypes";
import CardView, { type CardSaveHandler } from "./CardView";
import ColumnSettings from "./ColumnSettings";
import type { DeleteColumn } from "./columnDeletion";
import type { ColumnLock } from "./columnLocks";
import { resolveColumnAppearance } from "./columnStyleResolver";
import { columnTasks } from "./columnTasks";
import DoneColumnFilter from "./DoneColumnFilter";
import DoneColumnStack from "./DoneColumnStack";
import {
	type CompletionSelection,
	completionWindow,
	doneAtInWindow,
} from "./doneCompletionFilter";

interface Props {
	backlog?: Column | null;
	column: Column;
	onOpenCard: (card: Card) => void;
	onSaveCard?: CardSaveHandler;
	onAddCard: (payload: BoardCreatePayload) => Promise<void>;
	onOpenRequested?: () => void;
	/** A project Board (#480) treats other projects' cards as absent. Only a WIP limit still counts them, because the limit is shared. */
	scope?: (card: Card) => boolean;
	/** Board filter (#283) hides cards but leaves the badge and WIP color on the full column. A Done completion filter (#381) also changes the badge. */
	cardFilter?: (card: Card) => boolean;
	/** Omit both where the column has no settings to show. */
	onUpdateColumn?: (id: number, patch: ColumnPatch) => Promise<void>;
	onDeleteColumn?: DeleteColumn;
	lock?: ColumnLock;
	settingsReadOnly?: string;
}

const WIP_BADGE = {
	under: { label: "Within WIP limit", className: "bg-white text-neutral-700" },
	at: {
		label: "WIP limit reached",
		className: "bg-warning-100 text-warning-900",
	},
	over: {
		label: "WIP limit exceeded",
		className: "bg-error-100 text-error-900",
	},
};

function WipBadge({
	column,
	status,
	count,
}: {
	column: Column;
	status: ReturnType<typeof wipStatus>;
	count: number;
}) {
	if (status === "unlimited") {
		return (
			<span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-neutral-700">
				{count}
			</span>
		);
	}
	const { label, className } = WIP_BADGE[status];
	return (
		<span
			title={label}
			className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${className}`}
		>
			<span className="sr-only">{label}: </span>
			{count} / {column.wipLimit}
		</span>
	);
}

export default memo(ColumnView);

function ColumnView({
	backlog,
	column,
	onOpenCard,
	onSaveCard,
	onAddCard,
	onOpenRequested,
	scope,
	cardFilter,
	onUpdateColumn,
	onDeleteColumn,
	lock,
	settingsReadOnly,
}: Props) {
	const { id, isDone, color } = column;
	const headingId = useId();
	const [editing, setEditing] = useState(false);
	const [doneExpanded, setDoneExpanded] = useState(false);
	const [completion, setCompletion] = useState<CompletionSelection>({
		preset: "semua",
	});
	const completionWindowNow = isDone
		? completionWindow(completion, new Date())
		: null;
	const scopedCards = scope ? column.cards.filter(scope) : column.cards;
	const tasks = columnTasks(column);
	const countedCards =
		column.wipLimit === null && scope ? tasks.filter(scope) : tasks;
	const boardCards = cardFilter ? scopedCards.filter(cardFilter) : scopedCards;
	const shownCards =
		completionWindowNow && completionWindowNow.kind !== "open"
			? boardCards.filter((card) =>
					doneAtInWindow(card.doneAt, completionWindowNow),
				)
			: boardCards;
	const headerCount =
		!completionWindowNow || completionWindowNow.kind === "open"
			? countedCards.length
			: countedCards.filter(
					(card) =>
						(!cardFilter || cardFilter(card)) &&
						doneAtInWindow(card.doneAt, completionWindowNow),
				).length;
	const stackable = isDone && shownCards.length >= 2;
	const visibleCards =
		stackable && !doneExpanded ? shownCards.slice(0, 1) : shownCards;
	const [addCardTriggerSlot, setAddCardTriggerSlot] =
		useState<HTMLDivElement | null>(null);
	const columnRef = useRef<HTMLElement>(null);
	const columnMenuRef = useRef<HTMLButtonElement>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const editable = Boolean(onUpdateColumn && onDeleteColumn);
	const { setNodeRef, isOver } = useDroppable({
		id: `col-${column.id}`,
		data: { type: "column", columnId: column.id },
	});
	const status = wipStatus(tasks.length, column.wipLimit);
	const over = status === "over";

	const appearance = useMemo(
		() => resolveColumnAppearance({ id, isDone, color }, over),
		[id, isDone, color, over],
	);

	const colorClassName =
		appearance.kind === "inline" ? "custom-column" : appearance.className;
	const colorStyle =
		appearance.kind === "inline"
			? { ...appearance.style, "--column-color": appearance.style.borderColor }
			: undefined;
	const StatusIcon = isDone ? Check : Circle;
	const iconClassName =
		appearance.kind === "default" || appearance.kind === "legacy"
			? appearance.iconClassName
			: "text-neutral-700";

	return (
		<section
			ref={columnRef}
			aria-labelledby={headingId}
			className={`w-72 overflow-x-hidden overflow-y-auto overscroll-y-contain rounded-lg border transition-colors scrollbar-none ${editing ? "" : "scroll-pt-12"} ${colorClassName}`}
			style={colorStyle}
		>
			<header
				className={`px-3.5 pt-3.5 ${editing ? "" : `sticky top-0 z-10 ${over ? "bg-error-100" : "bg-inherit"}`}`}
			>
				<div className="flex items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-2">
						<span
							role="img"
							aria-label={isDone ? "Done" : "Open"}
							className={`flex size-6 shrink-0 items-center justify-center rounded-full bg-white ${iconClassName}`}
						>
							<StatusIcon size={15} aria-hidden />
						</span>
						<h2
							ref={headingRef}
							id={headingId}
							tabIndex={editable ? undefined : -1}
							className="truncate text-[15px] font-bold text-ink"
						>
							{column.title}
						</h2>
						<WipBadge column={column} status={status} count={headerCount} />
					</div>
					<div className="flex shrink-0 items-center gap-1">
						<div ref={setAddCardTriggerSlot} className="size-7" />
						{isDone && (
							<DoneColumnFilter value={completion} onChange={setCompletion} />
						)}
						{editable && (
							<button
								ref={columnMenuRef}
								type="button"
								onClick={() => {
									if (!editing && columnRef.current)
										columnRef.current.scrollTop = 0;
									setEditing(!editing);
								}}
								aria-label={`Edit ${column.title} column`}
								aria-expanded={editing}
								className={`flex size-7 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
									editing
										? "bg-neutral-200 text-neutral-700"
										: "text-neutral-600 hover:bg-neutral-200 hover:text-neutral-700"
								}`}
							>
								<Settings2 size={15} aria-hidden />
							</button>
						)}
					</div>
				</div>
			</header>
			<div className="px-2.5 pb-2.5">
				{column.policy && !editing && (
					<p className="mt-1 px-1 text-xs leading-snug text-neutral-700">
						{column.policy}
					</p>
				)}
				{editing && onUpdateColumn && onDeleteColumn && (
					<div className="px-1">
						<ColumnSettings
							column={column}
							lock={lock}
							readOnly={settingsReadOnly}
							onUpdateColumn={onUpdateColumn}
							onDeleteColumn={onDeleteColumn}
							onClose={() => setEditing(false)}
						/>
					</div>
				)}

				<SortableContext
					items={visibleCards.map((c) => `card-${c.id}`)}
					strategy={verticalListSortingStrategy}
				>
					<div
						ref={setNodeRef}
						className={`mt-2 flex min-h-16 flex-col gap-2 rounded-lg transition-colors ${
							isOver ? "bg-primary-100/40" : ""
						}`}
					>
						{shownCards.length === 0 && (
							<p className="rounded-lg border border-dashed border-neutral-300 bg-white/60 px-3 py-6 text-center text-xs text-neutral-700">
								{scopedCards.length === 0
									? "Nothing here yet."
									: "No matching cards"}
							</p>
						)}
						{visibleCards.map((card) => (
							<CardView
								key={card.id}
								card={card}
								onOpen={onOpenCard}
								onSaveCard={onSaveCard}
							/>
						))}
						{stackable && (
							<DoneColumnStack
								title={column.title}
								hiddenCount={shownCards.length - 1}
								expanded={doneExpanded}
								onToggle={() => setDoneExpanded((open) => !open)}
							/>
						)}
					</div>
				</SortableContext>

				<AddCard
					backlog={backlog}
					column={column}
					onAddCard={onAddCard}
					onOpenRequested={onOpenRequested}
					headerActions={{
						triggerSlot: addCardTriggerSlot,
						menuRef: editable ? columnMenuRef : headingRef,
					}}
				/>
			</div>
		</section>
	);
}
