import { useMemo } from "react";
import { useWorkspaceMembers } from "../comments";
import type { WorkItem } from "./trackerTypes";

export interface PlanningPeople {
	people: { id: number; name: string }[];
	/** False until the members are here; also after they failed to load. */
	loaded: boolean;
}

/** Whom Planning can filter by: the members, and whoever else has a Task here. */
export function usePlanningPeople(items: WorkItem[]): PlanningPeople {
	const members = useWorkspaceMembers();
	return useMemo(() => {
		const names = new Map<number, string>();
		for (const { assignees, parent } of items) {
			// Planning has no rows for Subtasks.
			if (parent) continue;
			for (const { id, displayName } of assignees) names.set(id, displayName);
		}
		for (const { userId, displayName } of members) {
			names.set(userId, displayName);
		}
		const people = [...names].map(([id, name]) => ({ id, name }));
		people.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
		return { people, loaded: members.length > 0 };
	}, [items, members]);
}
