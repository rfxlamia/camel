import { useEffect, useRef, useState } from "react";
import type { ListEditors } from "./ListRow";
import { loadListOptions } from "./loadListOptions";
import {
	createTrackerItemChanges,
	type TrackerItemChangeDeps,
} from "./trackerItemChanges";
import type { ItemPatchContext } from "./trackerItemPatch";

function useLatest<T>(value: T) {
	const ref = useRef(value);
	ref.current = value;
	return ref;
}

export function useProjectEditors(
	ctx: ItemPatchContext,
	queue: TrackerItemChangeDeps["queue"],
	statuses: ListEditors["statuses"],
	priorities: ListEditors["priorities"],
	projects: ListEditors["projects"],
): ListEditors {
	const { workspaceId } = ctx;
	const [options, setOptions] =
		useState<Awaited<ReturnType<typeof loadListOptions>>>();
	useEffect(() => {
		let active = true;
		setOptions(undefined);
		if (workspaceId !== null)
			void loadListOptions(workspaceId).then((result) => {
				if (active) setOptions(result);
			});
		return () => {
			active = false;
		};
	}, [workspaceId]);
	const labels = options?.labelResult.data ?? [];
	const members = options?.memberResult.data ?? [];
	const changes = createTrackerItemChanges({
		...ctx,
		queue,
		statusesRef: useLatest(statuses),
		prioritiesRef: useLatest(priorities),
		labelsRef: useLatest(labels),
		membersRef: useLatest(members),
	});
	return {
		statuses,
		priorities,
		projects,
		labels,
		members,
		labelsLoadState: options?.labelResult.state ?? "loading",
		membersLoadState: options?.memberResult.state ?? "loading",
		onStatusChange: changes.changeStatus,
		onPriorityChange: changes.changePriority,
		onPhaseChange: changes.changePhase,
		onProjectChange: changes.changeProject,
		onDateChange: changes.changeDate,
		onAssigneeToggle: changes.changeAssignee,
		onLabelToggle: changes.changeLabel,
	};
}
