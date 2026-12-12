import { useId } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import {
	GanttBarContent,
	GanttColumns,
	GanttDragArea,
	GanttFeatureItem,
	GanttFeatureList,
	GanttFeatureListGroup,
	GanttFeatureRow,
	GanttHeader,
	GanttProvider,
	GanttSidebar,
	GanttSidebarGroup,
	GanttSidebarItem,
	GanttTimeline,
	GanttToday,
} from "../../shared/gantt";
import type { DragMode } from "../../shared/gantt/ganttDates";
import { UserAvatar } from "../../shared/UserAvatar";
import {
	type BoardTimelineRow,
	buildBoardTimeline,
} from "./boardTimelineModel";
import type { Card, Column } from "./boardTypes";
import {
	type ColumnTimelineTone,
	columnTimelineTone,
} from "./columnTimelineTone";

function barLabel({ card, dates, percent, bar }: BoardTimelineRow): string {
	const parts = [
		`${card.title}: ${formatDueDate(dates.start)} to ${formatDueDate(dates.end)}, ${percent}% done`,
	];
	if (bar?.clippedStart) parts.push("starts before this view");
	if (bar?.clippedEnd) parts.push("ends after this view");
	return parts.join(", ");
}

function assigneeOf(card: Card) {
	const first = card.assignees[0];
	return first
		? { id: first.id, name: first.displayName || first.username }
		: null;
}

/** A card's row in the sidebar: its title, which opens it, and its owner. */
function SidebarCard({ card, onOpen }: { card: Card; onOpen: () => void }) {
	const assignee = assigneeOf(card);
	return (
		<GanttSidebarItem>
			<button
				type="button"
				onClick={onOpen}
				className="flex h-full w-full min-w-0 items-center gap-2 overflow-hidden px-3 text-left transition-colors duration-150 ease-out hover:bg-neutral-50 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary-600 active:bg-neutral-100 motion-reduce:transition-none"
			>
				<span className="min-w-0 flex-1 truncate font-medium text-neutral-900 text-sm">
					{card.title}
				</span>
				{assignee && (
					<span aria-hidden className="shrink-0">
						<UserAvatar
							userId={assignee.id}
							name={assignee.name}
							size={20}
							title={assignee.name}
							className="ring-1 ring-white"
						/>
					</span>
				)}
			</button>
			{assignee && <span className="sr-only">{assignee.name}</span>}
		</GanttSidebarItem>
	);
}

/** A card's timeline row: its bar, or a note when it lies outside the window. */
function CardRow({
	row,
	tone,
	onOpen,
}: {
	row: BoardTimelineRow;
	tone: ColumnTimelineTone;
	onOpen: () => void;
}) {
	if (!row.bar) {
		return (
			<GanttFeatureRow>
				<span className="sticky left-2 px-2 text-neutral-500 text-xs">
					Outside this view
				</span>
			</GanttFeatureRow>
		);
	}
	return (
		<GanttFeatureRow>
			<GanttFeatureItem
				id={`card-${row.card.id}`}
				start={row.dates.start}
				end={row.dates.end}
				label={barLabel(row)}
				onOpen={onOpen}
				className={`tracker-roadmap-bar ${tone.barClassName}`}
				style={tone.barStyle}
			>
				<GanttBarContent
					start={row.dates.start}
					end={row.dates.end}
					percent={row.percent}
					completed={row.percent === 100}
					assignee={assigneeOf(row.card)}
				/>
			</GanttFeatureItem>
		</GanttFeatureRow>
	);
}

/**
 * The board as a Gantt: one group per column (board order) in the sidebar,
 * each dated card's bar from its start date to its due date beside it.
 */
export default function BoardTimelineView({
	columns,
	windowStart,
	days,
	today,
	onOpenCard,
	onReschedule,
}: {
	columns: Column[];
	/** First day shown (`YYYY-MM-DD`). */
	windowStart: string;
	days: number;
	/** Today (`YYYY-MM-DD`); a line marks it when it is in the window. */
	today: string;
	onOpenCard: (card: Card) => void;
	/** Saves a dragged bar; `days` is whole days moved. Without it, bars only open. */
	onReschedule?: (card: Card, mode: DragMode, days: number) => void;
}) {
	const idBase = useId();
	const groups = buildBoardTimeline(columns, windowStart, days).map((g) => ({
		...g,
		labelId: `${idBase}-column-${g.column.id}`,
		tone: columnTimelineTone(g.column),
	}));

	const cardByKey = new Map(
		groups.flatMap((g) =>
			g.rows.map((row) => [`card-${row.card.id}`, row.card]),
		),
	);
	const rows = (
		<GanttFeatureList>
			{groups.map((g) => (
				<GanttFeatureListGroup
					key={g.column.id}
					labelId={g.labelId}
					bandClassName={g.tone.bandClassName}
					bandStyle={g.tone.bandStyle}
				>
					{g.rows.map((row) => (
						<CardRow
							key={row.card.id}
							row={row}
							tone={g.tone}
							onOpen={() => onOpenCard(row.card)}
						/>
					))}
				</GanttFeatureListGroup>
			))}
		</GanttFeatureList>
	);

	return (
		<GanttProvider windowStart={windowStart} days={days}>
			<GanttSidebar
				itemCount={groups.reduce((count, g) => count + g.rows.length, 0)}
				title="Timeline"
				showMilestones={false}
			>
				{groups.map((g) => (
					<GanttSidebarGroup
						key={g.column.id}
						labelId={g.labelId}
						name={g.column.title}
						count={g.rows.length}
						dotClassName={g.tone.dotClassName}
						bandClassName={g.tone.bandClassName}
						dotStyle={g.tone.dotStyle}
						bandStyle={g.tone.bandStyle}
					>
						{g.rows.map((row) => (
							<SidebarCard
								key={row.card.id}
								card={row.card}
								onOpen={() => onOpenCard(row.card)}
							/>
						))}
					</GanttSidebarGroup>
				))}
			</GanttSidebar>
			<GanttTimeline>
				<GanttHeader today={today} />
				<GanttColumns />
				{onReschedule ? (
					<GanttDragArea
						onMove={(key, mode, moved) => {
							const card = cardByKey.get(key);
							if (card) onReschedule(card, mode, moved);
						}}
					>
						{rows}
					</GanttDragArea>
				) : (
					rows
				)}
				<GanttToday today={today} />
			</GanttTimeline>
		</GanttProvider>
	);
}
