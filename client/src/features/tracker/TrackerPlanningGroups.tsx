import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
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
import { NothingMatches, TrackerPlanningTasks } from "./TrackerPlanningTasks";
import {
	planningGroupClass,
	planningHeaderClass,
} from "./TrackerSprintSection";
import { TrackerTakeOutDialog } from "./TrackerTakeOutDialog";
import type {
	TrackerEpic,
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
	/** Those of the project, as far as they are here. */
	epics: TrackerEpic[];
	filter: PlanningFilter;
	onMoveTask: MoveTask;
	/** Starts a new Task in the sprint, or in none. */
	onAddTask: (sprint: TrackerSprint | null) => void;
	renderSprint: (
		sprint: TrackerSprint,
		items: WorkItem[],
		heading: ReactNode,
		tasks: ReactNode,
	) => ReactNode;
}

/** The Tasks of each sprint and of "No sprint", and moving them around. */
export function TrackerPlanningGroups({
	project,
	sprints,
	items,
	statuses,
	epics,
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
	/** The groups someone closed on this visit; null is the one without a sprint. */
	const [closed, setClosed] = useState<ReadonlySet<number | null>>(new Set());
	const toggle = (id: number | null) =>
		setClosed((was) => {
			const next = new Set(was);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	const epicsById = useMemo(
		() => new Map(epics.map((epic) => [epic.id, epic])),
		[epics],
	);
	const showEstimates = project.timeEstimatesEnabled ?? false;
	const groups = planningGroups(items, project.id, sprints);
	/** The same with only the Tasks on screen. */
	const shownGroups = groups.map((group) => ({
		...group,
		items: group.items.filter(filter.shows),
	}));
	/** For dragging a closed group is empty, so a Task goes to its end. */
	const dropGroups = shownGroups.map((group) =>
		closed.has(group.sprint?.id ?? null) ? { ...group, items: [] } : group,
	);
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

	const parts = (index: number) => {
		const { sprint, items: all } = groups[index];
		const group = shownGroups[index];
		const id = sprint?.id ?? null;
		const open = !closed.has(id);
		return {
			heading: (
				<TrackerPlanningGroupHeading
					sprint={sprint}
					items={all}
					shown={filter.active ? group.items.length : undefined}
					showEstimates={showEstimates}
					open={open}
					onToggle={() => toggle(id)}
				/>
			),
			tasks: open && (
				<TrackerPlanningTasks
					group={group}
					hidden={group.items.length < all.length}
					epics={epicsById}
					statuses={statuses}
					showEstimates={showEstimates}
					choicesOf={(item, place) =>
						planningChoices(shownGroups, group, place, (to, placement) =>
							request(item, to, placement),
						)
					}
					onMenuLost={(item) =>
						// After React has taken the row and its menu out.
						queueMicrotask(() => refocus(item.key, id))
					}
					onAddTask={() => onAddTask(sprint)}
				/>
			),
		};
	};

	return (
		<div ref={rootRef} className="flex flex-col gap-3">
			{nothingMatches && (
				<NothingMatches
					onClear={() => {
						filter.clear();
						focusPlanningGroup(rootRef.current);
					}}
				/>
			)}
			<TrackerPlanningDrag items={items} groups={dropGroups} onDrop={drop}>
				{groups.map(({ sprint, items: all }, index) => {
					const { heading, tasks } = parts(index);
					return (
						<TrackerPlanningDropArea
							key={sprint?.id ?? "none"}
							group={dropGroups[index]}
						>
							{sprint ? (
								renderSprint(sprint, all, heading, tasks)
							) : (
								<section
									aria-label={groupName(null)}
									className={planningGroupClass}
								>
									<div className={planningHeaderClass}>{heading}</div>
									{tasks}
								</section>
							)}
						</TrackerPlanningDropArea>
					);
				})}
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
