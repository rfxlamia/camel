// #472 (AC10): the header's workspace statistics read these columns, so they
// must never be a project's.
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Column } from "../../types";
import { useBoardWorkflowScope } from "./useBoardWorkflowScope";

it("shows a project's columns only while its Board is shown", () => {
	const own = [{ id: 1, projectId: 5 }] as Column[];
	const workspace = [{ id: 2 }] as Column[];
	const { result } = renderHook(() => useBoardWorkflowScope(7, vi.fn()));
	act(() => {
		result.current.setProjectScope(5);
		result.current.learnOwnWorkflows(7, {
			columns: own,
			ownWorkflowProjectIds: [5],
		});
	});
	expect(result.current.shownColumns(own)).toBe(own);
	expect(result.current.shownColumns(workspace)).toBeNull();

	act(() => result.current.setProjectScope(null));

	expect(result.current.shownColumns(own)).toBeNull();
	expect(result.current.shownColumns(workspace)).toBe(workspace);
});
