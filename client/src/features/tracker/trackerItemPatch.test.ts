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

	it("keeps the estimate of a read that came before the reply (#410)", async () => {
		const estimated = (version: number, minutes: number) => ({
			...item(version, "saved"),
			estimate: { minutes, missing: 0 },
		});
		// A Board write's reply still carries the old estimate.
		for (const [read, shown] of [
			[estimated(2, 90), 90],
			[estimated(1, 30), 30],
		] as const) {
			const ctx = context([estimated(1, 30)]);
			mockUpdateWorkItem.mockImplementation(async () => {
				ctx.itemsRef.current = [read];
				return estimated(2, 30);
			});
			await applyItemPatch(ctx, "CA-1", build, "failed");
			expect(ctx.itemsRef.current[0]).toMatchObject({
				version: 2,
				estimate: { minutes: shown },
			});
		}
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

it.each([
	"board",
	"tracker",
] as const)("mirrors optimistic %s clears and restores both aliases on failure", async (source) => {
	const before = {
		...item(1, "Before"),
		columnId: source === "board" ? 1 : null,
		dueDate: "2026-12-20",
		endDate: "2026-12-20",
	};
	const ctx = context([before]);
	const field = source === "board" ? "dueDate" : "endDate";
	mockUpdateWorkItem.mockRejectedValueOnce(new Error("offline"));
	const pending = applyItemPatch(
		ctx,
		before.key,
		(current) => ({
			request: { version: 1, [field]: null },
			optimistic: { ...current, [field]: null },
			rollback: (latest) => ({ ...latest, [field]: current[field] }),
		}),
		"Failed",
	);
	expect(ctx.itemsRef.current[0]).toMatchObject({
		dueDate: null,
		endDate: null,
	});
	ctx.updateItems((rows) => rows.map((row) => ({ ...row, title: "New" })));
	await pending;
	expect(ctx.itemsRef.current[0]).toMatchObject({ ...before, title: "New" });
});
