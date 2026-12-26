import { groupName, isClosedTask, type PlanningGroup } from "./sprintPlanning";
import type { PlanningChoice } from "./TrackerPlanningMenu";
import type { TrackerSprint } from "./trackerTypes";
import type { TaskPlacement } from "./useTaskPlanning";

/** Where the Task at `index` can go; the groups hold the rows on screen. */
export function planningChoices(
	groups: PlanningGroup[],
	group: PlanningGroup,
	index: number,
	onChoose: (sprint: TrackerSprint | null, placement: TaskPlacement) => void,
): PlanningChoice[] {
	const { sprint, items } = group;
	const choices: PlanningChoice[] = [];
	// Past the row beside it, so that hidden Tasks keep their order.
	const [previous, next] = [items[index - 1], items[index + 1]];
	const add = (id: "up" | "down", placement: TaskPlacement) =>
		choices.push({
			id,
			label: `Move ${id}`,
			onChoose: () => onChoose(sprint, placement),
		});
	if (previous) add("up", { above: previous.key });
	if (next) add("down", { below: next.key });
	for (const { sprint: target } of groups) {
		if (target?.id === sprint?.id) continue;
		if (target && isClosedTask(items[index])) continue;
		choices.push({
			id: `to-${target?.id ?? "none"}`,
			label: `Move to ${groupName(target)}`,
			onChoose: () => onChoose(target, "end"),
		});
	}
	return choices;
}
