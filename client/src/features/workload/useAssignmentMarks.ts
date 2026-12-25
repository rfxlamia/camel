import { useEffect, useState } from "react";
import type { PickerOption } from "../../shared/pickerOption";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { workloadApi } from "./workloadApi";
import type { AssignmentMark } from "./workloadTypes";

const LABELS: Record<AssignmentMark["mark"], string> = {
	unavailable: "Unavailable",
	over_capacity: "Over capacity",
};

/** An existing card, or the dates of one that is not created yet. */
export interface AssignmentTarget {
	cardId?: number;
	startDate?: string | null;
	dueDate?: string | null;
}

const NONE: ReadonlyMap<number, string> = new Map();

/** Rows and pickers may render outside a workspace provider. */
function useActiveWorkspaceId(): number | null {
	try {
		// biome-ignore lint/correctness/useHookAtTopLevel: runs on every render; only its missing-provider error is caught.
		return useWorkspace().activeWorkspaceId;
	} catch {
		return null;
	}
}

/**
 * Members to mark in an assignee picker, asked only while it is open. Empty on
 * any failure: a mark never stands between a member and assigning.
 */
export function useAssignmentMarks(
	{ cardId, startDate, dueDate }: AssignmentTarget,
	enabled: boolean,
): ReadonlyMap<number, string> {
	const workspaceId = useActiveWorkspaceId();
	const [found, setFound] = useState<{
		key: string;
		marks: ReadonlyMap<number, string>;
	} | null>(null);
	const key = JSON.stringify([workspaceId, cardId, startDate, dueDate]);

	useEffect(() => {
		if (!enabled || workspaceId === null) return;
		let ignore = false;
		const target: Record<string, string | number> = {};
		if (cardId !== undefined) target.cardId = cardId;
		else {
			if (startDate) target.startDate = startDate;
			if (dueDate) target.dueDate = dueDate;
		}
		workloadApi
			.previewAssignment(workspaceId, target)
			.then(({ members }) => {
				if (ignore) return;
				const marks = new Map(members.map((m) => [m.userId, LABELS[m.mark]]));
				setFound({ key, marks });
			})
			.catch(() => {
				// No marks: a failed preview must not get in the way.
			});
		return () => {
			ignore = true;
			// Ask afresh next time: estimates and sprints may have changed.
			setFound(null);
		};
	}, [enabled, workspaceId, cardId, startDate, dueDate, key]);

	return enabled && found?.key === key ? found.marks : NONE;
}

/** Adds each member's mark to their option; option ids are user ids. */
export function withMarks(
	options: PickerOption[],
	marks: ReadonlyMap<number, string>,
): PickerOption[] {
	return options.map((option) => {
		const warning = marks.get(Number(option.id));
		return warning ? { ...option, warning } : option;
	});
}
