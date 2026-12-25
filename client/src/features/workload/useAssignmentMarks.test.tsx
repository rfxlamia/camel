import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ previewAssignment: vi.fn() }));
vi.mock("./workloadApi", () => ({ workloadApi: mocks }));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

import type { TaskFieldCommandDefinition } from "../../shared/taskFieldDefinitions";
import {
	useAssignmentMarks,
	withFieldMarks,
	withMarks,
} from "./useAssignmentMarks";

const answer = (userId: number) => ({
	members: [{ userId, mark: "over_capacity" }],
});

const hook = (cardId = 5, enabled = true) =>
	renderHook((props) => useAssignmentMarks(props, props.enabled), {
		initialProps: { cardId, enabled },
	});

describe("useAssignmentMarks", () => {
	beforeEach(() => {
		mocks.previewAssignment.mockReset().mockResolvedValue(answer(2));
	});

	it("asks only while enabled", async () => {
		const { result, rerender } = hook(5, false);
		expect(mocks.previewAssignment).not.toHaveBeenCalled();
		rerender({ cardId: 5, enabled: true });
		await waitFor(() => expect(result.current.get(2)).toBe("Over capacity"));
		expect(mocks.previewAssignment).toHaveBeenCalledWith(7, { cardId: 5 });
		rerender({ cardId: 5, enabled: false });
		expect(result.current.size).toBe(0);
	});

	it("never shows one card's marks on another", async () => {
		let late: (value: unknown) => void = () => {};
		const { result, rerender } = hook();
		await waitFor(() => expect(result.current.size).toBe(1));
		mocks.previewAssignment.mockImplementationOnce(
			() => new Promise((resolve) => (late = resolve)),
		);
		rerender({ cardId: 6, enabled: true });
		expect(result.current.size).toBe(0);
		mocks.previewAssignment.mockResolvedValue(answer(3));
		rerender({ cardId: 8, enabled: true });
		await waitFor(() => expect(result.current.has(3)).toBe(true));
		await act(async () => late(answer(2)));
		expect(result.current.has(2)).toBe(false);
	});

	it("marks nobody when the preview fails", async () => {
		mocks.previewAssignment.mockRejectedValue(new Error("down"));
		const { result } = hook();
		await act(async () => {});
		expect(result.current.size).toBe(0);
	});

	it("asks the workspace a form creates in, with its dates and sprint", () => {
		renderHook(() =>
			useAssignmentMarks(
				{
					workspaceId: 9,
					startDate: null,
					dueDate: "2026-12-11",
					sprintId: 3,
				},
				true,
			),
		);
		expect(mocks.previewAssignment).toHaveBeenCalledWith(9, {
			dueDate: "2026-12-11",
			sprintId: 3,
		});
	});

	it("marks only the assignee choices of the title menu", () => {
		const field = (id: string) =>
			({
				id,
				options: [{ id: "2", label: "Bob" }],
			}) as unknown as TaskFieldCommandDefinition;
		const [assignee, label] = withFieldMarks(
			[field("assigneeIds"), field("labelIds")],
			new Map([[2, "Unavailable"]]),
		);
		expect(assignee.options[0]).toMatchObject({ hint: "Unavailable" });
		expect(label.options[0]).not.toHaveProperty("hint");
	});

	it("sets the mark on the member's option only", () => {
		const options = [
			{ id: "2", label: "Bob", selected: false },
			{ id: "3", label: "Carol", selected: true },
		];
		expect(withMarks(options, new Map([[2, "Unavailable"]]))).toEqual([
			{ ...options[0], warning: "Unavailable" },
			options[1],
		]);
	});
});
