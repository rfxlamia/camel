// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { MyWorkItem } from "../shared/myWorkTypes";
import type { WorkItem } from "../types";
import {
	createSubtask,
	markWorkItemDone,
	reorderWorkItem,
	updateWorkItem,
	updateWorkItemStatus,
} from "./workItemMutations";

vi.mock("../api", () => ({
	api: {
		updateCard: vi.fn(),
		createSubtask: vi.fn(),
		updateWorkItem: vi.fn(),
		reorderWorkItem: vi.fn(),
		markMyWorkDone: vi.fn(),
	},
}));

const boardItem: WorkItem = {
	id: 7,
	key: "TE-9",
	source: "board",
	title: "ppo",
	description: "",
	status: {
		id: 1,
		kind: "status",
		name: "Backlog",
		position: 1024,
		colour: "blue",
		slot: "backlog",
	},
	priority: null,
	labels: [],
	assignees: [],
	version: 1,
	createdAt: "2026-08-31T00:00:00.000Z",
	updatedAt: "2026-08-31T00:00:00.000Z",
	columnId: 3,
	columnName: "Requested",
};

describe("workItemMutations", () => {
	it("adds a Subtask through its parent task", async () => {
		vi.mocked(api.createSubtask).mockResolvedValue(boardItem);
		expect(await createSubtask(12, "TE-1", "Copy")).toBe(boardItem);
		expect(api.createSubtask).toHaveBeenCalledWith(12, "TE-1", {
			title: "Copy",
		});
	});

	it.each([
		"board",
		"tracker",
	] as const)("routes %s Mark done through the My Work command and preserves its source", async (source) => {
		const item: MyWorkItem = {
			...boardItem,
			source,
			key: source === "board" ? "TE-9" : "CA-9",
			workspace: { id: 12, name: "Atlas", timezone: "UTC" },
			workspaceId: 12,
			workspaceName: "Atlas",
			identity: {
				workspaceId: 12,
				source,
				key: source === "board" ? "TE-9" : "CA-9",
			},
			canMarkDone: true,
			markDoneReason: null,
		};
		const completed = { ...item, source, version: 2 };
		vi.mocked(api.markMyWorkDone).mockResolvedValueOnce(completed as never);

		const updated = await markWorkItemDone(12, item);

		expect(api.markMyWorkDone).toHaveBeenCalledWith(
			12,
			source,
			item.key,
			item.version,
		);
		expect(updated.source).toBe(source);
		expect(updated.version).toBe(2);
	});

	it("routes board field updates by key", async () => {
		vi.mocked(api.updateWorkItem).mockResolvedValue({
			...boardItem,
			title: "updated",
			version: 2,
			updatedAt: "2026-09-01T00:00:00.000Z",
		} as never);

		const updated = await updateWorkItem(1, boardItem, {
			title: "updated",
			version: 1,
		});

		expect(api.updateWorkItem).toHaveBeenCalledWith(1, "TE-9", {
			title: "updated",
			version: 1,
		});
		expect(updated.title).toBe("updated");
		expect(updated.source).toBe("board");
		expect(updated.updatedAt).toBe("2026-09-01T00:00:00.000Z");
	});

	it("takes the status a move between workflows gave a card (#472)", async () => {
		const done = { ...boardItem.status, id: 5, name: "Done", slot: "done" };
		vi.mocked(api.updateWorkItem).mockResolvedValue({
			...boardItem,
			status: done,
			version: 2,
		} as never);
		const updated = await updateWorkItem(1, boardItem, {
			projectId: 2,
			version: 1,
		});
		expect(updated.status).toEqual(done);
	});

	it("sends the Epic of a board card and of an unplaced task (#475)", async () => {
		const answer = { ...boardItem, epicId: 40, version: 2 };

		vi.mocked(api.updateWorkItem).mockResolvedValue(answer);
		const patch = { epicId: 40, version: 1 };

		const card = await updateWorkItem(1, boardItem, patch);
		expect(api.updateWorkItem).toHaveBeenLastCalledWith(1, "TE-9", patch);
		expect(card).toMatchObject({ epicId: 40, source: "board", columnId: 3 });

		const unplaced: WorkItem = { ...boardItem, source: "tracker" };
		vi.mocked(api.updateWorkItem).mockResolvedValue({
			...answer,
			source: "tracker",
		});
		const item = await updateWorkItem(1, unplaced, patch);
		expect(api.updateWorkItem).toHaveBeenLastCalledWith(1, "TE-9", patch);
		expect(item).toMatchObject({ epicId: 40, source: "tracker" });
	});

	it("forwards a board card's start and due dates by key (#266)", async () => {
		vi.mocked(api.updateWorkItem).mockResolvedValue({
			...boardItem,
			startDate: "2026-12-07",
			dueDate: "2026-12-11",
			version: 2,
		} as never);

		const updated = await updateWorkItem(1, boardItem, {
			startDate: "2026-12-07",
			dueDate: "2026-12-11",
			version: 1,
		});

		expect(api.updateWorkItem).toHaveBeenCalledWith(1, "TE-9", {
			startDate: "2026-12-07",
			endDate: "2026-12-11",
			version: 1,
		});
		expect(updated.startDate).toBe("2026-12-07");
		expect(updated.dueDate).toBe("2026-12-11");
	});

	it.each([
		"2026-12-25",
		null,
	])("mirrors saved Board deadline %s", async (dueDate) => {
		const before = {
			...boardItem,
			endDate: "2026-12-20",
			dueDate: "2026-12-20",
		};
		vi.mocked(api.updateWorkItem).mockResolvedValue({
			...before,
			endDate: dueDate,
			dueDate,
			version: 2,
		} as never);
		expect(
			await updateWorkItem(1, before, { dueDate, version: 1 }),
		).toMatchObject({ dueDate, endDate: dueDate });
		expect(api.updateWorkItem).toHaveBeenLastCalledWith(1, "TE-9", {
			endDate: dueDate,
			version: 1,
		});
		expect(api.updateCard).not.toHaveBeenCalled();
	});

	it("routes board status changes through tracker PATCH", async () => {
		vi.mocked(api.updateWorkItem).mockResolvedValue({
			...boardItem,
			source: "board",
			status: { ...boardItem.status, id: 4, name: "Done", slot: "done" },
			version: 2,
		});

		await updateWorkItemStatus(1, boardItem, 4, 1);

		expect(api.updateWorkItem).toHaveBeenCalledWith(1, "TE-9", {
			statusId: 4,
			version: 1,
		});
	});

	it("routes reorder through tracker API and preserves source", async () => {
		const trackerItem: WorkItem = {
			...boardItem,
			source: "tracker",
			key: "CA-5",
		};
		vi.mocked(api.reorderWorkItem).mockResolvedValue({
			...trackerItem,
			position: 2048,
			version: 2,
		});

		const updated = await reorderWorkItem(1, trackerItem, {
			afterKey: "CA-3",
		});

		expect(api.reorderWorkItem).toHaveBeenCalledWith(1, "CA-5", {
			afterKey: "CA-3",
		});
		expect(updated.source).toBe("tracker");
		expect(updated.position).toBe(2048);
	});
});
