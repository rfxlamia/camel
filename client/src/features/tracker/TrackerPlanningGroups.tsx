import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { focusPage } from "./focusPage";
import {
	groupName,
	isClosedTask,
	type PlanningGroup,
	planningGroups,
} from "./sprintPlanning";
import { TrackerPlanningGroupHeading } from "./TrackerPlanningGroupHeading";
import type { PlanningChoice } from "./TrackerPlanningMenu";
import { TrackerPlanningRow } from "./TrackerPlanningRow";
import type {
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { MoveTask, TaskPlacement } from "./useTaskPlanning";

interface Props {
	project: TrackerProject;
	/** Those that have not ended. */
	sprints: TrackerSprint[];
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	onMoveTask: MoveTask;
	renderSprint: (
		sprint: TrackerSprint,
		taskCount: number,
		rows: ReactNode,
	) => ReactNode;
}

/** The Tasks of each sprint and of "No sprint", and moving them around. */
export function TrackerPlanningGroups({
	project,
	sprints,
	items,
	statuses,
	onMoveTask,
	renderSprint,
}: Props) {
	const rootRef = useRef<HTMLDivElement>(null);
	/** The Task being moved: its row, and so its focus, may go away. */
	const movingRef = useRef<{ key: string; sprintId: number | null } | null>(
		null,
	);
	const [said, setSaid] = useState({ text: "", count: 0 });
	const groups = planningGroups(items, project.id, sprints);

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
		const moved = await onMoveTask(item.key, sprintId, placement);
		const shown = sprint !== null || !isClosedTask(item);
		setSaid(({ count }) => ({
			text: moved
				? `${item.key} moved to ${groupName(sprint)}${shown ? `, place ${moved.place} of ${moved.of}` : ""}.`
				: "",
			count: count + 1,
		}));
	};

	const choicesFor = (
		item: WorkItem,
		index: number,
		group: PlanningGroup,
	): PlanningChoice[] => {
		const choices: PlanningChoice[] = [];
		const offer = (
			label: string,
			sprint: TrackerSprint | null,
			placement: "up" | "down" | "end",
		) =>
			choices.push({
				id: placement === "end" ? `to-${sprint?.id ?? "none"}` : placement,
				label,
				onChoose: () => void move(item, sprint, placement),
			});
		if (index > 0) offer("Move up", group.sprint, "up");
		if (index < group.items.length - 1) {
			offer("Move down", group.sprint, "down");
		}
		for (const { sprint } of groups) {
			if (sprint?.id === group.sprint?.id) continue;
			if (sprint && isClosedTask(item)) continue;
			offer(`Move to ${groupName(sprint)}`, sprint, "end");
		}
		return choices;
	};

	const renderRows = (group: PlanningGroup) =>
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
						choices={choicesFor(item, index, group)}
						onMenuLost={() =>
							// After React has taken the row and its menu out.
							queueMicrotask(() => refocus(item.key, group.sprint?.id ?? null))
						}
					/>
				))}
			</ul>
		) : (
			<p className="mt-2 text-muted text-sm">
				{group.sprint
					? "No tasks yet."
					: "Open tasks that are in no sprint show up here."}
			</p>
		);

	return (
		<div ref={rootRef} className="flex flex-col gap-3">
			{groups.map((group) =>
				group.sprint ? (
					renderSprint(group.sprint, group.items.length, renderRows(group))
				) : (
					<section
						key="none"
						aria-label={groupName(null)}
						className="rounded-lg border border-line bg-surface px-3 py-2.5 shadow-sm md:px-4"
					>
						<TrackerPlanningGroupHeading
							sprint={null}
							taskCount={group.items.length}
						/>
						{renderRows(group)}
					</section>
				),
			)}
			<p role="status" className="sr-only">
				{said.text}
			</p>
		</div>
	);
}
