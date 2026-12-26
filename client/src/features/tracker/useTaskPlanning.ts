import { type MutableRefObject, useRef } from "react";
import { api } from "../../api";
import type { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import { isCompleted } from "../../shared/trackerRollup";
import { moveTaskInSprint } from "../../shared/workItemMutations";
import { failureStatus, versionedSaveError } from "./projectSaveError";
import { planningItems } from "./sprintPlanning";
import { type ItemPatchContext, mergeWritten } from "./trackerItemPatch";
import {
	optimisticReorderPosition,
	POSITION_GAP,
	reorderNeighborBody,
} from "./trackerProjectOrdering";
import type { WorkItem } from "./trackerTypes";

/**
 * Where in the group: beside a row, or where a drag was dropped on one. A move
 * is placed when its turn comes, so `above` and `below` name the side: two
 * quick clicks past the same row must not swap it back.
 */
export type TaskPlacement =
	| "end"
	| { above: string }
	| { below: string }
	| { over: string };

/** Moves a Task; answers its new place, or `null` when it did not move. */
export type MoveTask = (
	key: string,
	sprintId: number | null,
	placement: TaskPlacement,
	/** Whether the person saw it as completed: what they agreed to. */
	seenCompleted: boolean,
) => Promise<{ place: number; of: number } | null>;

function targetIndex(
	placement: TaskPlacement,
	siblings: WorkItem[],
	/** The Task's place in the group now, or -1 when it joins it. */
	from: number,
): number {
	if (placement === "end") return siblings.length;
	const find = (key: string) => siblings.findIndex((item) => item.key === key);
	if ("above" in placement) return find(placement.above);
	if ("below" in placement) {
		const row = find(placement.below);
		return row === -1 ? -1 : row + 1;
	}
	const over = find(placement.over);
	// Dragged down inside its group, it takes the place after that row.
	return over !== -1 && from !== -1 && over >= from ? over + 1 : over;
}

export const TASK_CHANGED =
	"Someone else changed this task first. This is the latest version.";

/** What to tell the person when a Task could not go to a sprint. */
export function moveError(err: unknown): string {
	if (failureStatus(err) === 404) {
		return "That sprint or task is no longer available.";
	}
	return versionedSaveError(err, "Couldn't move the task.", TASK_CHANGED);
}

/** Moves Tasks between sprints and orders them, in each Task's write queue. */
export function useTaskPlanning(
	ctx: ItemPatchContext,
	queue: ReturnType<typeof createItemMutationQueue>,
	deletedKeysRef: MutableRefObject<Set<string>>,
): MoveTask {
	const { workspaceId, itemsRef, updateItems, showToast, loadData } = ctx;
	/** Refused moves per key, so moves queued before a refusal are dropped. */
	const refusals = useRef(new Map<string, number>());

	/** Shows the server's copy, which the merge of a list load would hold back. */
	const readAgain = async (ws: number, key: string) => {
		try {
			const fresh = await api.getWorkItem(ws, key);
			updateItems((prev) =>
				prev.map((it) =>
					it.key === key && it.version <= fresh.version ? fresh : it,
				),
			);
		} catch (err) {
			if (failureStatus(err) !== 404) return;
			deletedKeysRef.current.add(key);
			updateItems((prev) => prev.filter((it) => it.key !== key));
		}
	};

	return (key, sprintId, placement, seenCompleted) => {
		const refusedBefore = refusals.current.get(key);
		return queue.enqueue(key, async () => {
			const item = itemsRef.current.find((it) => it.key === key);
			if (
				workspaceId === null ||
				item?.projectId == null ||
				ctx.recoveryBlockedItemKeysRef.current.has(key) ||
				refusals.current.get(key) !== refusedBefore
			) {
				return null;
			}
			// Leaving a sprint means something else for a completed Task, and it may
			// have been completed or reopened while this move waited.
			if (
				sprintId === null &&
				item.sprintId != null &&
				isCompleted(item) !== seenCompleted
			) {
				showToast(TASK_CHANGED, "error");
				return null;
			}
			const group = planningItems(itemsRef.current, item.projectId, sprintId);
			const siblings = group.filter((it) => it.key !== key);
			const joins = (item.sprintId ?? null) !== sprintId;
			const from = joins ? -1 : group.findIndex((it) => it.key === key);
			const index = targetIndex(placement, siblings, from);
			if (index < 0 || index > siblings.length || (!joins && index === from)) {
				return null;
			}

			const order = [
				...siblings.slice(0, index),
				item,
				...siblings.slice(index),
			];
			// A sprint puts a Task without neighbours last; the Backlog would not.
			const atEnd = joins && index === siblings.length && sprintId !== null;
			const neighbors =
				atEnd || siblings.length === 0 ? {} : reorderNeighborBody(order, index);
			const moved = new Map<string, number>();
			if (index > 0 && order[index - 1].sprintPosition == null) {
				// The server numbers the whole group then, so do the same here.
				order.forEach((it, i) => {
					moved.set(it.key, (i + 1) * POSITION_GAP);
				});
			} else {
				const positions = order.map((it) => ({
					...it,
					position: it.sprintPosition ?? undefined,
				}));
				moved.set(key, optimisticReorderPosition(positions, index));
			}
			const before = new Map(order.map((it) => [it.key, it] as const));
			updateItems((prev) =>
				prev.map((it) => {
					const sprintPosition = moved.get(it.key);
					return sprintPosition === undefined
						? it
						: { ...it, sprintId, sprintPosition };
				}),
			);

			try {
				const updated = await moveTaskInSprint(workspaceId, item, {
					version: item.version,
					sprintId,
					fromSprintId: item.sprintId ?? null,
					...neighbors,
				});
				updateItems((prev) =>
					prev.map((it) =>
						it.key === key ? (mergeWritten(it, updated) ?? it) : it,
					),
				);
				return { place: index + 1, of: order.length };
			} catch (err) {
				updateItems((prev) =>
					prev.map((it) => {
						const old = moved.has(it.key) ? before.get(it.key) : undefined;
						if (!old || old.version !== it.version) return it;
						const { sprintId, sprintPosition } = old;
						return { ...it, sprintId, sprintPosition };
					}),
				);
				showToast(moveError(err), "error");
				const status = failureStatus(err);
				// Without an answer a reload would fail too and replace the page.
				if (status >= 400 && status < 500) {
					refusals.current.set(key, (refusedBefore ?? 0) + 1);
					await readAgain(workspaceId, key);
					void loadData();
				}
				return null;
			}
		});
	};
}
