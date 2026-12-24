// @vitest-environment node
import { expect, it } from "vitest";
import { followTaskSprints } from "./followTaskSprints";
import type { WorkItem } from "./trackerTypes";

const item = (
	id: number,
	sprintId: number | null | undefined,
	taskId?: number,
) =>
	({
		id,
		sprintId,
		parent: taskId ? { id: taskId, key: `CA-${taskId}`, title: "Task" } : null,
	}) as WorkItem;

it("gives a Subtask its Task's sprint, also none", () => {
	const items = [item(5, 61, 1), item(1, 62), item(2, null), item(6, 61, 2)];
	expect(followTaskSprints(items).map(({ sprintId }) => sprintId)).toEqual([
		62,
		62,
		null,
		null,
	]);
});

it("leaves the rest as it is: up to date, or without its Task here", () => {
	const items = [item(1, 61), item(5, 61, 1), item(6, 63, 9), item(2, null)];
	items.push(item(7, undefined, 2));
	followTaskSprints(items).forEach((followed, index) => {
		expect(followed).toBe(items[index]);
	});
});
