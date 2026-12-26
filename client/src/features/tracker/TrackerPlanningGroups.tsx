import { Plus } from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { isCompleted } from "../../shared/trackerRollup";
import { focusPage, focusPlanningGroup } from "./focusPage";
import { planningChoices } from "./planningChoices";
import {
	groupName,
	isClosedTask,
	type PlanningGroup,
	planningGroups,
} from "./sprintPlanning";
import {
	TrackerPlanningDrag,
	TrackerPlanningDropArea,
} from "./TrackerPlanningDrag";
import { TrackerPlanningGroupHeading } from "./TrackerPlanningGroupHeading";
import { TrackerPlanningRow } from "./TrackerPlanningRow";
import { TrackerTakeOutDialog } from "./TrackerTakeOutDialog";
import type {
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";
import {
	type MoveTask,
	TASK_CHANGED,
	type TaskPlacement,
} from "./useTaskPlanning";

interface Props {
	project: TrackerProject;
	/** Those that have not ended. */
	sprints: TrackerSprint[];
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	filter: PlanningFilter;
	onMoveTask: MoveTask;
	/** Starts a new Task in the sprint, or in none. */
	onAddTask: (sprint: TrackerSprint | null) => void;
	renderSprint: (
		sprint: TrackerSprint,
		tasks: WorkItem[],
		rows: ReactNode,
	) => ReactNode;
}

/** The Tasks of each sprint and of "No sprint", and moving them around. */
export function TrackerPlanningGroups({
	project,
	sprints,
	items,
	statuses,
	filter,
	onMoveTask,
	onAddTask,
	renderSprint,
}: Props) {
	const showToast = useShowToast();
	const rootRef = useRef<HTMLDivElement>(null);
	/** The Task being moved: its row, and so its focus, may go away. */
	const movingRef = useRef<{ key: string; sprintId: number | null } | null>(
		null,
	);
	/** The completed Task someone wants out of a running sprint. */
	const [asking, setAsking] = useState<{
		key: string;
		sprintId: number;
		placement: TaskPlacement;
	} | null>(null);
	const [said, setSaid] = useState({ text: "", count: 0 });
	const showEstimates = project.timeEstimatesEnabled ?? false;
	const groups = planningGroups(items, project.id, sprints);
	/** The same with only the Tasks on screen. */
	const shownGroups = groups.map((group) => ({
		...group,
		items: group.items.filter(filter.shows),
	}));
	const nothingMatches =
		groups.some((group) => group.items.length > 0) &&
		shownGroups.every((group) => group.items.length === 0);

	const refocus = (key: string, sprintId: number | null) => {
		const { activeElement } = document;
		if (activeElement && activeElement !== document.body) return;
		const find = (selector: string) =>
			rootRef.current?.querySelector<HTMLElement>(selector);
		const target =
			find(`[data-planning-task="${key}"]`) ??
			find(`[data-planning-group="${sprintId ?? "none"}"]`);
		if (target) target.focus();
		else focusPage();
	};
	useLayoutEffect(() => {
		const moving = movingRef.current;
		if (moving) refocus(moving.key, moving.sprintId);
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said` changes when a move has ended.
	useLayoutEffect(() => {
		movingRef.current = null;
	}, [said]);

	const move = async (
		item: WorkItem,
		sprint: TrackerSprint | null,
		placement: TaskPlacement,
	) => {
		const sprintId = sprint?.id ?? null;
		movingRef.current = { key: item.key, sprintId };
		const moved = await onMoveTask(
			item.key,
			sprintId,
			placement,
			isCompleted(item),
		);
		const shown = sprint !== null || !isClosedTask(item);
		setSaid(({ count }) => ({
			text: moved
				? `${item.key} moved to ${groupName(sprint)}${shown ? `, place ${moved.place} of ${moved.of}` : ""}.`
				: "",
			count: count + 1,
		}));
	};

	/** Moves the Task, or first asks when a sprint would lose a result. */
	const request = (
		item: WorkItem,
		sprint: TrackerSprint | null,
		placement: TaskPlacement,
	) => {
		const from = sprints.find(({ id }) => id === item.sprintId);
		if (!sprint && from?.state === "running" && isCompleted(item)) {
			setAsking({ key: item.key, sprintId: from.id, placement });
		} else void move(item, sprint, placement);
	};

	// Looked up again on each render: live changes can answer the question.
	const askedSprint = sprints.find(
		({ id, state }) => id === asking?.sprintId && state === "running",
	);
	const askedItem = items.find(
		(item) =>
			item.key === asking?.key &&
			item.sprintId === asking.sprintId &&
			isCompleted(item),
	);
	const lostQuestion = asking !== null && !(askedSprint && askedItem);
	useEffect(() => {
		if (!lostQuestion) return;
		setAsking(null);
		showToast(TASK_CHANGED, "error");
	}, [lostQuestion, showToast]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when the question goes, after its dialog gave the focus back.
	useEffect(() => {
		if (asking) return () => refocus(asking.key, asking.sprintId);
	}, [asking]);

	const drop = (
		item: WorkItem,
		{ sprint }: PlanningGroup,
		over: string | null,
	) => {
		const joins = (item.sprintId ?? null) !== (sprint?.id ?? null);
		if (joins && sprint && isClosedTask(item)) {
			showToast("Reopen this task before adding it to a sprint.", "error");
			return;
		}
		request(item, sprint, over ? { over } : "end");
	};

	const renderTasks = (group: PlanningGroup, total: number) => (
		<>
			{renderRows(group, total)}
			<button
				type="button"
				aria-label={`Add task to ${groupName(group.sprint)}`}
				onClick={() => onAddTask(group.sprint)}
				className={`${buttonGhostClass} mt-2 any-pointer-coarse:min-h-11`}
			>
				<Plus size={14} aria-hidden />
				Add task
			</button>
		</>
	);

	const renderRows = (group: PlanningGroup, total: number) =>
		group.items.length > 0 ? (
			<ul className="mt-2 flex flex-col">
				{group.items.map((item, index) => (
					<TrackerPlanningRow
						key={item.key}
						item={item}
						phaseName={
							project.phases.find((phase) => phase.id === item.phaseId)?.name ??
							"No phase"
						}
						statuses={statuses}
						showEstimate={showEstimates}
						choices={planningChoices(
							shownGroups,
							group,
							index,
							(sprint, placement) => request(item, sprint, placement),
						)}
						onMenuLost={() =>
							// After React has taken the row and its menu out.
							queueMicrotask(() => refocus(item.key, group.sprint?.id ?? null))
						}
					/>
				))}
			</ul>
		) : (
			<p className="mt-2 text-muted text-sm">
				{total > 0
					? "No matching tasks"
					: group.sprint
						? "No tasks yet."
						: "Open tasks that are in no sprint show up here."}
			</p>
		);

	return (
		<div ref={rootRef} className="flex flex-col gap-3">
			{nothingMatches && (
				<div
					role="status"
					className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted text-sm"
				>
					No tasks match these filters.
					<button
						type="button"
						onClick={() => {
							filter.clear();
							focusPlanningGroup(rootRef.current);
						}}
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
					>
						Clear filters
					</button>
				</div>
			)}
			<TrackerPlanningDrag groups={shownGroups} onDrop={drop}>
				{groups.map(({ sprint, items: all }, index) => (
					<TrackerPlanningDropArea
						key={sprint?.id ?? "none"}
						group={shownGroups[index]}
					>
						{sprint ? (
							renderSprint(
								sprint,
								all,
								renderTasks(shownGroups[index], all.length),
							)
						) : (
							<section
								aria-label={groupName(null)}
								className="rounded-lg border border-line bg-surface px-3 py-2.5 shadow-sm md:px-4"
							>
								<TrackerPlanningGroupHeading
									sprint={null}
									items={all}
									showEstimates={showEstimates}
								/>
								{renderTasks(shownGroups[index], all.length)}
							</section>
						)}
					</TrackerPlanningDropArea>
				))}
			</TrackerPlanningDrag>
			{asking && askedSprint && askedItem && (
				<TrackerTakeOutDialog
					taskKey={askedItem.key}
					sprintName={askedSprint.name}
					onConfirm={() => {
						setAsking(null);
						void move(askedItem, null, asking.placement);
					}}
					onCancel={() => setAsking(null)}
				/>
			)}
			<p role="status" className="sr-only">
				{said.text}
			</p>
		</div>
	);
}
