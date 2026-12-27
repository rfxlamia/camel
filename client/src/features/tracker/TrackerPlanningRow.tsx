import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Layers } from "lucide-react";
import { useContext, useState } from "react";
import { Link } from "react-router";
import {
	hasSubtasks,
	SubtaskProgress,
	subtaskProgressText,
} from "../../shared/SubtaskProgress";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { useStartConvert } from "./convertContext";
import { EpicMark } from "./EpicList";
import { EstimateNote } from "./EstimateNote";
import { ListEditorContext } from "./ListRow";
import { PlanningEstimate } from "./PlanningEstimate";
import { PlanningField } from "./PlanningFields";
import { PlanningMenuButton } from "./PlanningMenuButton";
import { ExpandedSubtasks } from "./SubtaskRows";
import type { PlanningChoice } from "./TrackerPlanningMenu";
import type { TrackerEpic, TrackerVocabulary, WorkItem } from "./trackerTypes";
import { useStartTrash } from "./trashContext";

// Each row is a grid of its own, so only the title and the Epic may stretch.
const GRID = "@min-[48rem]/project:grid @min-[48rem]/project:gap-x-3";
const COLUMNS = `${GRID} @min-[48rem]/project:grid-cols-[3rem_4.5rem_minmax(0,2fr)_minmax(0,1fr)_8rem]`;
const COLUMNS_WITH_ESTIMATE = `${GRID} @min-[48rem]/project:grid-cols-[3rem_4.5rem_minmax(0,2fr)_minmax(0,1fr)_7rem_8rem]`;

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

/** The task link stretches under the separate editing controls. */
export function PlanningTaskLink({
	item,
	epics,
	statuses,
	showEstimate,
}: CellProps) {
	const taskLink = useTaskLink();
	const editors = useContext(ListEditorContext);
	const [expanded, setExpanded] = useState(false);
	const counts = hasSubtasks(item.subtasks) ? item.subtasks : null;

	const epic = item.epicId == null ? undefined : epics.get(item.epicId);
	const names = item.assignees.map(({ displayName }) => displayName).join(", ");
	return (
		<div
			className={`relative flex min-w-0 flex-1 flex-wrap items-center gap-x-3 rounded-md px-2 py-1 text-sm hover:bg-subtle ${columns(showEstimate)}`}
		>
			<span className="order-first min-w-0 basis-full @min-[48rem]/project:order-none @min-[48rem]/project:col-start-3 @min-[48rem]/project:row-start-1">
				<Link
					{...taskLink(taskPath(item.key))}
					className="wrap-anywhere after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-focus"
				>
					<span className="sr-only">
						{item.status.name}, {item.key},{" "}
					</span>
					<span data-task-title>{item.title}</span>
					<span className="sr-only">
						, Epic: {item.epicId == null ? "none" : (epic?.title ?? "…")}
						{showEstimate && (
							<>
								, Estimate: <EstimateNote item={item} />
							</>
						)}
						, Assignee: {names || "nobody"}
					</span>
				</Link>
				{counts && editors && (
					<button
						type="button"
						className="relative ml-2 inline-flex min-h-8 items-center text-muted hover:text-content"
						aria-expanded={expanded}
						aria-label={`Subtasks of ${item.key}: ${subtaskProgressText(counts)}`}
						onClick={() => setExpanded(!expanded)}
					>
						<SubtaskProgress counts={counts} />
					</button>
				)}
			</span>
			<PlanningField item={item} statuses={statuses} />
			<span className="text-muted text-xs tabular-nums">{item.key}</span>
			<span className="flex min-w-0 items-center gap-1.5 text-content text-xs">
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
			{showEstimate && <PlanningEstimate item={item} />}
			<PlanningField item={item} />
			{counts && editors && expanded && (
				<div className="relative col-span-full min-w-0 basis-full pl-5">
					<ExpandedSubtasks
						source={editors.subtaskSource}
						task={item}
						statuses={statuses}
					/>
				</div>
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
			data-testid={`tracker-row-${item.key}`}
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
			<PlanningTaskMenu item={item} choices={choices} onMenuLost={onMenuLost} />
		</li>
	);
}

export function PlanningTaskMenu({
	item,
	choices = [],
	onMenuLost,
}: {
	item: WorkItem;
	choices?: PlanningChoice[];
	onMenuLost?: () => void;
}) {
	const convert = useStartConvert();
	const trash = useStartTrash();
	const actions = [...choices];
	if (convert)
		actions.push({
			id: "convert",
			label: "Convert",
			onChoose: () => convert({ type: "task", item }),
		});
	if (trash)
		actions.push({
			id: "delete",
			label: "Delete",
			onChoose: () => trash({ type: "task", item }),
		});
	return actions.length ? (
		<PlanningMenuButton
			label={choices.length ? `Move ${item.key}` : `Actions for ${item.key}`}
			choices={actions}
			taskKey={item.key}
			onLost={onMenuLost}
		/>
	) : (
		<PlanningRowSpacer />
	);
}
