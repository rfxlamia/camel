import { resolveToggle } from "../../shared/trackerUtils";
import type { PropertyPatch } from "./TrackerProperties";
import type { WorkItem } from "./trackerTypes";

export type ItemPropertyPatch = PropertyPatch & {
	projectId?: number;
	phaseId?: number | null;
};

export interface DetailDraft {
	title: string;
	description: string;
	startDate: string;
	endDate: string;
}

/** True when a live event concerns the item shown on the detail page. */
export function trackerEventKey(
	event: { type: string; payload?: unknown; trackerItemId?: number },
	itemKey: string,
	itemId: number | null,
	itemSource: WorkItem["source"] | null,
): boolean {
	const payload = event.payload as { key?: string } | undefined;
	if (payload?.key) return payload.key === itemKey;
	if (
		event.type.startsWith("card.") &&
		payload?.key &&
		payload.key === itemKey
	) {
		return true;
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

/** Builds the save PATCH; dates are sent only when they differ from `latest`. */
export function buildDraftPatch(
	draft: DetailDraft,
	latest: WorkItem,
): {
	title: string;
	description: string;
	version: number;
	startDate?: string | null;
	endDate?: string | null;
} {
	const patch: ReturnType<typeof buildDraftPatch> = {
		title: draft.title,
		description: draft.description,
		version: latest.version,
	};
	if (draft.startDate !== (latest.startDate ?? "")) {
		patch.startDate = draft.startDate || null;
	}
	if (draft.endDate !== (latest.endDate ?? "")) {
		patch.endDate = draft.endDate || null;
	}
	return patch;
}
