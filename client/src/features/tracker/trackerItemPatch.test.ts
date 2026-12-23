// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/apiRequest";
import type { WorkItem } from "./trackerTypes";

const { mockUpdateWorkItem } = vi.hoisted(() => ({
	mockUpdateWorkItem: vi.fn(),
}));

vi.mock("../../shared/workItemMutations", () => ({
	updateWorkItem: (...a: unknown[]) => mockUpdateWorkItem(...a),
	updateWorkItemStatus: vi.fn(),
}));

import { applyItemPatch, type ItemPatchContext } from "./trackerItemPatch";

function item(version: number, title: string): WorkItem {
	return { key: "CA-1", version, title } as unknown as WorkItem;
}

function context(initial: WorkItem[]) {
	const ctx: ItemPatchContext = {
		workspaceId: 7,
		itemsRef: { current: initial },
		recoveryBlockedItemKeysRef: { current: new Set() },
		updateItems: (updater) => {
			ctx.itemsRef.current = updater(ctx.itemsRef.current);
		},
		showToast: vi.fn(),
		loadData: vi.fn().mockResolvedValue(true),
	};
	return ctx;
}

const build = (current: WorkItem) => ({
	request: { version: current.version, priorityId: 2 },
	optimistic: { ...current, title: "optimistic" },
	rollback: (latest: WorkItem) => latest,
});

describe("applyItemPatch", () => {
	it("applies the PATCH response over the optimistic item", async () => {
		const ctx = context([item(1, "old")]);
		mockUpdateWorkItem.mockResolvedValue(item(2, "saved"));
		await applyItemPatch(ctx, "CA-1", build, "failed");
		expect(ctx.itemsRef.current[0]).toEqual(item(2, "saved"));
	});

	it("keeps a newer version a refresh installed while the PATCH was in flight", async () => {
		const ctx = context([item(1, "old")]);
		mockUpdateWorkItem.mockImplementation(async () => {
			ctx.itemsRef.current = [item(3, "someone else")];
			return item(2, "saved");
		});
		await applyItemPatch(ctx, "CA-1", build, "failed");
		expect(ctx.itemsRef.current[0]).toEqual(item(3, "someone else"));
	});

	it("shows why the server refused a change and restores the item", async () => {
		const ctx = context([item(1, "old")]);
		mockUpdateWorkItem.mockRejectedValue(
			new ApiError("Remove this task's dependencies first.", 400),
		);
		await applyItemPatch(
			ctx,
			"CA-1",
			(current) => ({
				...build(current),
				rollback: (latest) => ({ ...latest, title: current.title }),
			}),
			"failed",
		);
		expect(ctx.showToast).toHaveBeenCalledWith(
			"Remove this task's dependencies first.",
			"error",
		);
		expect(ctx.itemsRef.current[0]).toEqual(item(1, "old"));
		expect(ctx.loadData).not.toHaveBeenCalled();
	});

	it("keeps the general message when the server gives no reason", async () => {
		const ctx = context([item(1, "old")]);
		mockUpdateWorkItem.mockRejectedValue(new ApiError("Internal", 500));
		await applyItemPatch(ctx, "CA-1", build, "failed");
		expect(ctx.showToast).toHaveBeenCalledWith("failed", "error");
	});
});
