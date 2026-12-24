import { resolveToggle } from "../../shared/trackerUtils";
import type { PropertyPatch } from "./TrackerProperties";
import type { WorkItem } from "./trackerTypes";

export type ItemPropertyPatch = PropertyPatch & {
	projectId?: number;
	phaseId?: number | null;
	epicId?: number | null;
};

export interface DetailDraft {
	title: string;
	description: string;
	startDate: string;
	endDate: string;
}

/** True when a live event concerns the item shown on the detail page. */
export function trackerEventKey(
	event: {
		type: string;
		payload?: unknown;
		trackerItemId?: number;
		cardId?: number;
	},
	itemKey: string,
	itemId: number | null,
	itemSource: WorkItem["source"] | null,
): boolean {
	const payload = event.payload as { key?: string } | undefined;
	if (payload?.key) return payload.key === itemKey;
	// A column remap and a project deletion name their cards by id only.
	if (event.type.startsWith("card.") && event.cardId != null) {
		return event.cardId === itemId;
	}
	if (
		event.trackerItemId != null &&
		itemId != null &&
		itemSource === "tracker"
	) {
		return event.trackerItemId === itemId;
	}
	return false;
}

/** True when a live event changes the Task a Subtask takes its project from. */
export function isParentEvent(
	event: Parameters<typeof trackerEventKey>[0],
	parent: WorkItem["parent"],
): boolean {
	return (
		!!parent &&
		/^(card|tracker)\.(updated|moved|deleted)$/.test(event.type) &&
		trackerEventKey(event, parent.key, parent.id, "tracker")
	);
}

/** Turns assignee/label toggles into the full id lists the API expects. */
export function resolvePropertyPatch(
	patch: ItemPropertyPatch,
	current: WorkItem,
): Record<string, unknown> {
	const { assigneeToggle, labelToggle, ...rest } = patch;
	const result: Record<string, unknown> = { ...rest };

	if (assigneeToggle !== undefined) {
		const ids = current.assignees.map((a) => a.id);
		result.assigneeIds = resolveToggle(ids, assigneeToggle);
	}
	if (labelToggle !== undefined) {
		const ids = current.labels.map((l) => l.id);
		result.labelIds = resolveToggle(ids, labelToggle);
	}
	return result;
}

/** The schedule's last day: a board card ends on its due date (#266). */
export function scheduleEnd(item: WorkItem): string | null {
	return (item.source === "board" ? item.dueDate : item.endDate) ?? null;
}

/**
 * Builds the save PATCH; dates are sent only when they differ from `latest`.
 * The draft's end field is a board card's due date.
 */
export function buildDraftPatch(
	draft: DetailDraft,
	latest: WorkItem,
): {
	title: string;
	description: string;
	version: number;
	startDate?: string | null;
	endDate?: string | null;
	dueDate?: string | null;
} {
	const patch: ReturnType<typeof buildDraftPatch> = {
		title: draft.title,
		description: draft.description,
		version: latest.version,
	};
	if (draft.startDate !== (latest.startDate ?? "")) {
		patch.startDate = draft.startDate || null;
	}
	if (draft.endDate !== (scheduleEnd(latest) ?? "")) {
		const end = draft.endDate || null;
		if (latest.source === "board") patch.dueDate = end;
		else patch.endDate = end;
	}
	return patch;
}
