import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Clock, GripVertical, Layers, UserPlus } from "lucide-react";

import { Link } from "react-router";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { taskPath, useOpenTask, useTaskLink } from "../../shared/taskLink";
import { UserAvatar } from "../../shared/UserAvatar";
import { EpicMark } from "./EpicList";
import { EstimateNote } from "./EstimateNote";
import { itemEstimate } from "./estimateTime";
import { PlanningMenuButton } from "./PlanningMenuButton";
import type { PlanningChoice } from "./TrackerPlanningMenu";
import type { TrackerEpic, TrackerVocabulary, WorkItem } from "./trackerTypes";

// Each row is a grid of its own, so only the title and the Epic may stretch.
const GRID = "@min-[48rem]/project:grid @min-[48rem]/project:gap-x-3";
const COLUMNS = `${GRID} @min-[48rem]/project:grid-cols-[7rem_4.5rem_minmax(0,2fr)_minmax(0,1fr)_8rem]`;
const COLUMNS_WITH_ESTIMATE = `${GRID} @min-[48rem]/project:grid-cols-[7rem_4.5rem_minmax(0,2fr)_minmax(0,1fr)_7rem_8rem]`;

const columns = (showEstimate: boolean) =>
	showEstimate ? COLUMNS_WITH_ESTIMATE : COLUMNS;

/** As wide as a row's handle or menu button, so the columns line up. */
export const PlanningRowSpacer = () => (
	<span className="w-8 shrink-0 any-pointer-coarse:w-11" />
);

/** What the columns are; for the eye only, as each cell says what it is. */
export function PlanningColumnLabels({
	showEstimate,
}: {
	showEstimate: boolean;
}) {
	return (
		<div
			aria-hidden
			className="hidden items-center gap-1 border-line border-b pb-1.5 font-semibold text-muted text-xs @min-[48rem]/project:flex"
		>
			<PlanningRowSpacer />
			<div className={`min-w-0 flex-1 px-2 ${columns(showEstimate)}`}>
				<span>Status</span>
				<span>Key</span>
				<span>Task</span>
				<span>Epic</span>
				{showEstimate && <span>Estimate</span>}
				<span>Assignee</span>
			</div>
			<PlanningRowSpacer />
		</div>
	);
}

interface CellProps {
	item: WorkItem;
	epics: ReadonlyMap<number, TrackerEpic>;
	statuses: TrackerVocabulary[];
	showEstimate: boolean;
}

/** The cells of one Task; all of them open it. */
export function PlanningTaskLink({
	item,
	epics,
	statuses,
	showEstimate,
}: CellProps) {
	const openTask = useOpenTask();
	const taskLink = useTaskLink();
	const missing = showEstimate && itemEstimate(item).minutes === null;
	const epic = item.epicId == null ? undefined : epics.get(item.epicId);
	const names = item.assignees.map(({ displayName }) => displayName).join(", ");
	return (
		<div
			className={`flex min-w-0 flex-1 items-center rounded-md px-2 hover:bg-subtle ${columns(showEstimate)}`}
		>
			<Link
				{...taskLink(taskPath(item.key))}
				className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md py-1 text-sm focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11 @min-[48rem]/project:col-span-full @min-[48rem]/project:row-start-1 @min-[48rem]/project:grid @min-[48rem]/project:grid-cols-subgrid`}
			>
				<span className="inline-flex min-w-0 items-center gap-1.5 text-muted text-xs">
					<StatusGlyph spec={statusGlyphSpec(statuses, item.status.id)} />
					<span className="wrap-anywhere">{item.status.name}</span>
				</span>
				<span className="text-muted text-xs tabular-nums">{item.key}</span>
				<span
					data-task-title
					className="order-first min-w-0 basis-full text-content wrap-anywhere @min-[48rem]/project:order-none"
				>
					{item.title}
				</span>
				<span className="flex min-w-0 items-center gap-1.5 text-content text-xs">
					<span className="sr-only">Epic:</span>
					{item.epicId == null ? (
						<>
							<Layers size={15} aria-hidden className="text-muted" />
							<span className="sr-only">none</span>
						</>
					) : epic ? (
						<>
							<EpicMark id={epic.id} />
							<span className="min-w-0 truncate" title={epic.title}>
								{epic.title}
							</span>
						</>
					) : (
						// The Epics load on their own, and can fail to.
						"…"
					)}
				</span>
				{showEstimate && (
					<span
						className={
							missing ? "hidden @min-[48rem]/project:block" : "min-w-0"
						}
					>
						<span className="sr-only">Estimate:</span>
						<span className={missing ? "sr-only" : undefined}>
							<EstimateNote item={item} />
						</span>
					</span>
				)}
				<span
					className={`flex min-w-0 items-center gap-1.5 text-muted text-xs ${item.assignees.length > 1 ? "flex-wrap" : ""}`}
				>
					<span className="sr-only">Assignee:</span>
					{item.assignees.length === 0 && (
						<>
							<UserPlus size={15} aria-hidden />
							<span className="sr-only">nobody</span>
						</>
					)}
					{item.assignees.map(({ id, displayName }) => (
						<UserAvatar
							key={id}
							userId={id}
							name={displayName}
							size={20}
							title={displayName}
						/>
					))}
					{names && (
						<span
							className={
								item.assignees.length === 1
									? "sr-only @min-[48rem]/project:not-sr-only @min-[48rem]/project:truncate"
									: "sr-only"
							}
						>
							{names}
						</span>
					)}
				</span>
			</Link>
			{missing && (
				<button
					type="button"
					aria-label={`Estimate ${item.key}`}
					title="Set estimate"
					onClick={() => openTask(taskPath(item.key, "#estimate"))}
					className="relative col-start-5 row-start-1 -ml-2 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-primary-100 hover:text-link focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
				>
					<Clock size={15} aria-hidden />
				</button>
			)}
		</div>
	);
}

interface Props extends CellProps {
	choices: PlanningChoice[];
	/** The row went away under its open menu, and focus with it. */
	onMenuLost: () => void;
}

/** One Task in a group on Planning, to drag or to move. */
export function TrackerPlanningRow({
	item,
	epics,
	statuses,
	showEstimate,
	choices,
	onMenuLost,
}: Props) {
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
		activeIndex,
	} = useSortable({ id: item.key });

	return (
		<li
			ref={setNodeRef}
			data-sortable-key={item.key}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			// A line shows where a Task from another group would go.
			className={`relative flex items-center gap-1 ${isDragging ? "opacity-50" : ""} ${isOver && activeIndex === -1 ? "before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:rounded-full before:bg-focus" : ""}`}
		>
			<button
				type="button"
				ref={setActivatorNodeRef}
				aria-label={`Reorder ${item.key}`}
				{...attributes}
				{...listeners}
				className="inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus active:cursor-grabbing any-pointer-coarse:size-11"
			>
				<GripVertical size={14} aria-hidden />
			</button>
			<PlanningTaskLink
				item={item}
				epics={epics}
				statuses={statuses}
				showEstimate={showEstimate}
			/>
			{choices.length > 0 ? (
				<PlanningMenuButton
					label={`Move ${item.key}`}
					choices={choices}
					taskKey={item.key}
					onLost={onMenuLost}
				/>
			) : (
				<PlanningRowSpacer />
			)}
		</li>
	);
}
