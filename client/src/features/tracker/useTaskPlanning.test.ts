import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import { planningItems } from "./sprintPlanning";
import type { WorkItem } from "./trackerTypes";
import { type TaskPlacement, useTaskPlanning } from "./useTaskPlanning";
import { useTrackerProjectItems } from "./useTrackerProjectItems";

const status = {
	id: 1,
	kind: "status" as const,
	name: "Todo",
	position: 1,
	colour: "x",
	category: "backlog" as const,
};
const task = (
	id: number,
	sprintId: number | null,
	sprintPosition: number | null,
) =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		projectId: 1,
		status,
		sprintId,
		sprintPosition,
	});

const showToast = vi.fn();
const loadData = vi.fn(async () => true);
const blocked = new Set<string>();

function setup(items: WorkItem[]) {
	const { result } = renderHook(() => {
		const store = useTrackerProjectItems();
		const move = useTaskPlanning(
			{
				workspaceId: 7,
				itemsRef: store.itemsRef,
				updateItems: store.updateItems,
				recoveryBlockedItemKeysRef: { current: blocked },
				showToast,
				loadData,
			},
			store.queue,
			store.deletedKeysRef,
		);
		return { store, move };
	});
	const { store } = result.current;
	act(() => store.updateItems(() => items));
	return {
		store,
		move: (
			key: string,
			sprintId: number | null,
			placement: TaskPlacement,
			seenCompleted = false,
		) => result.current.move(key, sprintId, placement, seenCompleted),
		order: (sprintId: number | null) =>
			planningItems(store.itemsRef.current, 1, sprintId).map((it) => it.id),
		item: (id: number) => store.itemsRef.current.find((it) => it.id === id),
	};
}
const bodies = () =>
	apiMock.moveTaskInSprint.mock.calls.map(([, key, body]) => [key, body]);

/** Answers as the server does: a new version, and a place where it was put. */
let place: number;
beforeEach(() => {
	place = 0;
	apiMock.moveTaskInSprint.mockImplementation(
		async (_ws, key, { version, sprintId }) => ({
			...task(Number(key.slice(3)), sprintId, place),
			version: version + 1,
		}),
	);
});
afterEach(() => {
	resetApiMock();
	showToast.mockClear();
	loadData.mockClear();
	blocked.clear();
});

const group = () => [task(1, 61, 1024), task(2, 61, 2048), task(3, 61, 3072)];

describe("moving a Task on Planning", () => {
	it.each<[string, string, number | null, TaskPlacement, object, number]>([
		["above a row", "CA-3", 61, { above: "CA-2" }, { beforeKey: "CA-1" }, 1536],
		[
			"above the first row",
			"CA-2",
			61,
			{ above: "CA-1" },
			{ afterKey: "CA-1" },
			0,
		],
		["below a row", "CA-1", 61, { below: "CA-2" }, { beforeKey: "CA-2" }, 2560],
		[
			"onto a later row",
			"CA-1",
			61,
			{ over: "CA-3" },
			{ beforeKey: "CA-3" },
			4096,
		],
		[
			"onto an earlier row",
			"CA-3",
			61,
			{ over: "CA-1" },
			{ afterKey: "CA-1" },
			0,
		],
		["to a sprint", "CA-4", 61, "end", {}, 4096],
		[
			"onto a row of a sprint",
			"CA-4",
			61,
			{ over: "CA-2" },
			{ beforeKey: "CA-1" },
			1536,
		],
		["to an empty sprint", "CA-1", 62, "end", {}, 1024],
		[
			"to the end of No sprint",
			"CA-1",
			null,
			"end",
			{ beforeKey: "CA-4" },
			2048,
		],
	])("sends one neighbour for a move %s", async (_name, key, sprintId, placement, neighbors, at) => {
		place = at;
		const { move, item } = setup([...group(), task(4, null, 1024)]);
		let shown: WorkItem | undefined;
		const id = Number(key.slice(3));
		apiMock.moveTaskInSprint.mockImplementationOnce(async () => {
			shown = item(id);
			return { ...task(id, sprintId, at), version: 2 };
		});
		await act(async () => {
			expect(await move(key, sprintId, placement)).not.toBeNull();
		});
		expect(bodies()).toEqual([
			[
				key,
				{
					version: 1,
					sprintId,
					fromSprintId: id === 4 ? null : 61,
					...neighbors,
				},
			],
		]);
		expect(shown).toMatchObject({ sprintId, sprintPosition: at, version: 1 });
		expect(item(id)).toMatchObject({ sprintId, version: 2 });
	});

	it("sends nothing for a move that changes nothing", async () => {
		const { move } = setup(group());
		await act(async () => {
			for (const [key, placement] of [
				["CA-1", { above: "CA-2" }],
				["CA-3", { below: "CA-2" }],
				["CA-3", "end"],
				["CA-2", { over: "CA-2" }],
				["CA-2", { over: "CA-9" }],
				["CA-2", { above: "CA-9" }],
				["CA-2", { below: "CA-9" }],
				["CA-9", { above: "CA-1" }],
			] as [string, TaskPlacement][]) {
				expect(await move(key, 61, placement)).toBeNull();
			}
			blocked.add("CA-2");
			expect(await move("CA-2", 61, { above: "CA-1" })).toBeNull();
		});
		expect(apiMock.moveTaskInSprint).not.toHaveBeenCalled();
	});

	it("moves twice for two quick clicks, each with the current version", async () => {
		const { move, order } = setup(group());
		apiMock.moveTaskInSprint
			.mockResolvedValueOnce({ ...task(3, 61, 1536), version: 2 })
			.mockResolvedValueOnce({ ...task(3, 61, 0), version: 3 });
		await act(async () => {
			await Promise.all([
				move("CA-3", 61, { above: "CA-2" }),
				move("CA-3", 61, { above: "CA-1" }),
			]);
		});
		expect(bodies()).toEqual([
			[
				"CA-3",
				{ version: 1, sprintId: 61, fromSprintId: 61, beforeKey: "CA-1" },
			],
			[
				"CA-3",
				{ version: 2, sprintId: 61, fromSprintId: 61, afterKey: "CA-1" },
			],
		]);
		expect(order(61)).toEqual([3, 1, 2]);
	});

	it.each([
		["above", "CA-3", 1536, [1, 3, 2]],
		["below", "CA-1", 2560, [2, 1, 3]],
	])("does not swap back for a second move %s the same row", async (side, key, at, expected) => {
		const { move, order } = setup(group());
		apiMock.moveTaskInSprint.mockResolvedValue({
			...task(Number(key.slice(3)), 61, at),
			version: 2,
		});
		const placement = { [side]: "CA-2" } as TaskPlacement;
		await act(async () => {
			await Promise.all([move(key, 61, placement), move(key, 61, placement)]);
		});
		expect(apiMock.moveTaskInSprint).toHaveBeenCalledTimes(1);
		expect(order(61)).toEqual(expected);
	});

	it.each([
		["completed", false],
		["reopened", true],
	])("does not take a Task out that was %s while the move waited", async (_name, seen) => {
		const completed = {
			...status,
			id: 3,
			name: "Done",
			category: "completed" as const,
		};
		const { store, move, item } = setup(
			group().map((it) => ({ ...it, status: seen ? completed : status })),
		);
		await act(async () => {
			const first = move("CA-1", 61, { below: "CA-2" }, seen);
			const out = move("CA-1", null, "end", seen);
			apiMock.moveTaskInSprint.mockImplementation(async () => ({
				...task(1, 61, 3072),
				status: seen ? status : completed,
				version: 2,
			}));
			await first;
			expect(await out).toBeNull();
		});
		expect(store.itemsRef.current).toHaveLength(3);
		expect(apiMock.moveTaskInSprint).toHaveBeenCalledTimes(1);
		expect(item(1)?.sprintId).toBe(61);
		expect(showToast.mock.calls).toEqual([
			[
				"Someone else changed this task first. This is the latest version.",
				"error",
			],
		]);
	});

	it("numbers No sprint like the server when the Task before has no place", async () => {
		const { move, order, item } = setup([
			task(1, null, null),
			task(2, null, null),
			task(3, null, null),
		]);
		apiMock.moveTaskInSprint.mockImplementationOnce(async () => {
			expect(order(null)).toEqual([2, 1, 3]);
			return { ...task(1, null, 2048), version: 2 };
		});
		await act(async () => void (await move("CA-1", null, { below: "CA-2" })));
		expect(bodies()).toEqual([
			[
				"CA-1",
				{ version: 1, sprintId: null, fromSprintId: null, beforeKey: "CA-2" },
			],
		]);
		expect(order(null)).toEqual([2, 1, 3]);
		expect(item(3)?.sprintPosition).toBe(3072);
	});
});

describe("a move that fails", () => {
	const fail = (err: unknown) =>
		apiMock.moveTaskInSprint.mockRejectedValueOnce(err);

	it.each([
		[
			"offline",
			new TypeError("Failed to fetch"),
			"Couldn't move the task. Check your connection and try again.",
		],
		[
			"a server error",
			new ApiError("x", 500),
			"Couldn't move the task. Try again.",
		],
	])("puts everything back and loads nothing after %s", async (_name, err, text) => {
		const before = [task(1, null, null), task(2, null, null)];
		const { move, store } = setup(before);
		fail(err);
		await act(async () => {
			expect(await move("CA-1", null, { below: "CA-2" })).toBeNull();
		});
		expect(store.itemsRef.current).toEqual(before);
		expect(showToast.mock.calls).toEqual([[text, "error"]]);
		expect(loadData).not.toHaveBeenCalled();
		expect(apiMock.getWorkItem).not.toHaveBeenCalled();
	});

	it("puts everything back after a refusal at the same version", async () => {
		const before = group();
		const { move, store } = setup(before);
		apiMock.getWorkItem.mockResolvedValue(before[0]);
		fail(new ApiError("This sprint has ended.", 409, "sprint_ended"));
		await act(async () => void (await move("CA-1", 62, "end")));
		expect(store.itemsRef.current).toEqual(before);
		expect(showToast).toHaveBeenCalledWith("This sprint has ended.", "error");
		expect(loadData).toHaveBeenCalledTimes(1);
	});

	it("shows the newer Task after a conflict and drops moves queued before it", async () => {
		const { move, item } = setup(group());
		apiMock.getWorkItem.mockResolvedValue({ ...task(1, 62, 1024), version: 5 });
		fail(new ApiError("x", 409, "version_conflict"));
		await act(async () => {
			await Promise.all([
				move("CA-1", 61, { below: "CA-2" }),
				move("CA-1", 61, { below: "CA-3" }),
			]);
		});
		expect(apiMock.moveTaskInSprint).toHaveBeenCalledTimes(1);
		expect(item(1)).toMatchObject({ sprintId: 62, version: 5 });
		expect(showToast.mock.calls).toEqual([
			[
				"Someone else changed this task first. This is the latest version.",
				"error",
			],
		]);
		await act(async () => void (await move("CA-1", null, "end")));
		expect(bodies().at(-1)).toEqual([
			"CA-1",
			{ version: 5, sprintId: null, fromSprintId: 62 },
		]);
	});

	it("shows a Task whose sprint is gone without one, at the same version", async () => {
		const { move, order } = setup(group());
		apiMock.getWorkItem.mockResolvedValue(task(1, null, null));
		fail(new ApiError("Not found", 404));
		await act(async () => void (await move("CA-1", 61, { below: "CA-2" })));
		expect(order(null)).toEqual([1]);
		expect(showToast).toHaveBeenCalledWith(
			"That sprint or task is no longer available.",
			"error",
		);
	});

	it("takes out a Task that is gone, also for a load that started before", async () => {
		const { move, store, order } = setup(group());
		const install = store.beginItemsLoad();
		apiMock.getWorkItem.mockRejectedValue(new ApiError("Not found", 404));
		fail(new ApiError("Not found", 404));
		await act(async () => void (await move("CA-1", 61, { below: "CA-2" })));
		act(() => install(group()));
		expect(order(61)).toEqual([2, 3]);
	});

	it("keeps a newer version that arrived meanwhile", async () => {
		const { move, store, item } = setup(group());
		apiMock.moveTaskInSprint.mockImplementationOnce(async () => {
			store.updateItems((prev) =>
				prev.map((it) =>
					it.id === 1 ? { ...task(1, 62, 7), version: 2 } : it,
				),
			);
			throw new TypeError("Failed to fetch");
		});
		await act(async () => void (await move("CA-1", 61, { below: "CA-2" })));
		expect(item(1)).toMatchObject({ sprintId: 62, version: 2 });
	});
});
