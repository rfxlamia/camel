import type { MutableRefObject } from "react";
import type { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import {
	priorityGroupKey,
	projectGroupKey,
	resolveToggle,
	statusGroupKey,
	type TrackerGroupBy,
} from "../../shared/trackerUtils";
import type { WorkspaceMember } from "../../types";
import {
	applyItemPatch,
	type ItemPatchBuild,
	type ItemPatchContext,
} from "./trackerItemPatch";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";

/**
 * Expands a collapsed group so a moved item stays visible. With `onlyWhen`,
 * the group is expanded only while the list is grouped by that dimension.
 */
export type RevealTrackerGroup = (
	groupKey: string,
	onlyWhen?: TrackerGroupBy,
) => void;

export interface TrackerItemChangeDeps extends ItemPatchContext {
	queue: ReturnType<typeof createItemMutationQueue>;
	statusesRef: MutableRefObject<TrackerVocabulary[]>;
	prioritiesRef: MutableRefObject<TrackerVocabulary[]>;
	labelsRef: MutableRefObject<TrackerVocabulary[]>;
	membersRef: MutableRefObject<WorkspaceMember[]>;
	revealGroup?: RevealTrackerGroup;
	editBoardDates?: boolean;
}

export interface TrackerItemChanges {
	changeDate: (
		item: WorkItem,
		dates: { startDate: string | null; endDate: string | null },
	) => void;
	changeStatus: (item: WorkItem, statusId: number) => void;
	changeProject: (item: WorkItem, projectId: number) => void;
	changePriority: (item: WorkItem, priorityId: number | null) => void;
	changePhase: (item: WorkItem, phaseId: number) => void;
	changeAssignee: (item: WorkItem, toggledId: number) => void;
	changeLabel: (item: WorkItem, toggledId: number) => void;
}

const retry = (what: string) =>
	`Couldn't ${what}. Check your connection and try again.`;

export function createTrackerItemChanges(
	deps: TrackerItemChangeDeps,
): TrackerItemChanges {
	const enqueue = (item: WorkItem, run: () => Promise<void>) => {
		void deps.queue.enqueue(item.key, run);
	};
	const patch = (itemKey: string, build: ItemPatchBuild, message: string) =>
		applyItemPatch(deps, itemKey, build, message);
	const latest = (key: string) =>
		deps.itemsRef.current.find((it) => it.key === key);

	return {
		changeDate(item, dates) {
			const board = item.source === "board";
			if (board && !deps.editBoardDates) return;
			const nextStart = dates.startDate;
			const nextEnd = dates.endDate;
			enqueue(item, () =>
				patch(
					item.key,
					(current) => {
						if (
							(current.startDate ?? null) === nextStart &&
							((board ? current.dueDate : current.endDate) ?? null) === nextEnd
						) {
							return null;
						}
						return {
							request: {
								startDate: nextStart,
								...(board ? { dueDate: nextEnd } : { endDate: nextEnd }),
								version: current.version,
							},
							optimistic: {
								...current,
								startDate: nextStart,
								...(board ? { dueDate: nextEnd } : { endDate: nextEnd }),
							},
							rollback: (l) => ({
								...l,
								startDate: current.startDate,
								...(board
									? { dueDate: current.dueDate }
									: { endDate: current.endDate }),
							}),
						};
					},
					retry("update the date"),
				),
			);
		},

		changeStatus(item, statusId) {
			enqueue(item, async () => {
				const current = latest(item.key);
				if (!current || current.status.id === statusId) return;
				const nextStatus = deps.statusesRef.current.find(
					(s) => s.id === statusId,
				);
				if (!nextStatus) return;
				deps.revealGroup?.(statusGroupKey(statusId));
				await patch(
					item.key,
					(c) => ({
						request: { statusId, version: c.version },
						optimistic: { ...c, status: nextStatus },
						rollback: (l) => ({ ...l, status: current.status }),
					}),
					retry("change the status"),
				);
			});
		},

		changeProject(item, projectId) {
			enqueue(item, async () => {
				const current = latest(item.key);
				if (!current || current.projectId === projectId) return;
				deps.revealGroup?.(projectGroupKey(projectId), "project");
				// A Task leaves a project only after the member's yes (#478), so the
				// row keeps what is stored until the answer to the request.
				const asksFirst = current.projectId != null;
				await patch(
					item.key,
					(c) => ({
						request: { projectId, phaseId: null, version: c.version },
						optimistic: asksFirst ? c : { ...c, projectId, phaseId: null },
						rollback: (l) =>
							asksFirst ? l : { ...l, projectId: null, phaseId: null },
					}),
					retry("change the project"),
				);
			});
		},

		changePriority(item, priorityId) {
			enqueue(item, async () => {
				const current = latest(item.key);
				if (!current) return;
				deps.revealGroup?.(priorityGroupKey(priorityId), "priority");
				await patch(
					item.key,
					(c) => {
						if ((c.priority?.id ?? null) === priorityId) return null;
						const nextPriority =
							priorityId === null
								? null
								: (deps.prioritiesRef.current.find(
										(p) => p.id === priorityId,
									) ?? null);
						if (priorityId !== null && nextPriority === null) return null;
						return {
							request: { priorityId, version: c.version },
							optimistic: { ...c, priority: nextPriority },
							rollback: (l) => ({ ...l, priority: current.priority }),
						};
					},
					retry("change the priority"),
				);
			});
		},

		changePhase(item, phaseId) {
			enqueue(item, () =>
				patch(
					item.key,
					(current) => {
						if (current.phaseId === phaseId) return null;
						return {
							request: {
								projectId: current.projectId ?? null,
								phaseId,
								version: current.version,
							},
							optimistic: { ...current, phaseId },
							rollback: (l) => ({ ...l, phaseId: current.phaseId ?? null }),
						};
					},
					retry("change the phase"),
				),
			);
		},

		changeAssignee(item, toggledId) {
			const message = retry("update assignees");
			enqueue(item, () =>
				patch(
					item.key,
					(current) => {
						const nextIds = resolveToggle(
							current.assignees.map((a) => a.id),
							toggledId,
						);
						const nextAssignees = nextIds.map((id) => {
							const existing = current.assignees.find((a) => a.id === id);
							if (existing) return existing;
							const member = deps.membersRef.current.find(
								(m) => m.userId === id,
							);
							if (!member) return null;
							return {
								id: member.userId,
								username: member.username,
								displayName: member.displayName,
							};
						});
						if (nextAssignees.some((a) => a === null)) {
							deps.showToast(message, "error");
							return null;
						}
						return {
							request: { assigneeIds: nextIds, version: current.version },
							optimistic: {
								...current,
								assignees: nextAssignees as WorkItem["assignees"],
							},
							rollback: (l) => ({ ...l, assignees: current.assignees }),
						};
					},
					message,
				),
			);
		},

		changeLabel(item, toggledId) {
			const message = retry("update labels");
			enqueue(item, () =>
				patch(
					item.key,
					(current) => {
						const nextIds = resolveToggle(
							current.labels.map((l) => l.id),
							toggledId,
						);
						const nextLabels = nextIds.map(
							(id) =>
								current.labels.find((l) => l.id === id) ??
								deps.labelsRef.current.find((l) => l.id === id) ??
								null,
						);
						if (nextLabels.some((l) => l === null)) {
							deps.showToast(message, "error");
							return null;
						}
						return {
							request: { labelIds: nextIds, version: current.version },
							optimistic: {
								...current,
								labels: nextLabels as TrackerVocabulary[],
							},
							rollback: (l) => ({ ...l, labels: current.labels }),
						};
					},
					message,
				),
			);
		},
	};
}
