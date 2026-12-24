import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import type { Card, Column } from "../../types";
import { useBoardDragInteractions } from "./useBoardDragInteractions";

afterEach(() => {
	cleanup();
	resetApiMock();
});

it.each([
	[
		"the Epic is Done (#475)",
		new ApiError("Reopen the Epic first.", 409, "epic_done"),
		"Reopen the Epic first.",
	],
	[
		"the column is full",
		new ApiError("WIP limit reached for this column", 409),
		"WIP limit reached — finish something first.",
	],
])("says why a picked column was refused: %s", async (_why, refusal, text) => {
	apiMock.moveCard.mockRejectedValue(refusal);
	const card = { id: 5, columnId: 1, version: 3, position: 1 } as Card;
	const columns = [
		{ id: 1, title: "Done", cards: [card] },
		{ id: 2, title: "Doing", cards: [] },
	] as unknown as Column[];
	const showToast = vi.fn();
	const { result } = renderHook(() =>
		useBoardDragInteractions({
			activeWorkspaceId: 7,
			board: {
				columns,
				setColumns: vi.fn(),
				refresh: vi.fn(async () => {}),
				cancelScheduledRefresh: vi.fn(),
			} as never,
			showToast,
		}),
	);
	await act(async () => {
		await result.current.changeColumn(card, 2);
	});
	expect(apiMock.moveCard).toHaveBeenCalledOnce();
	expect(showToast).toHaveBeenCalledExactlyOnceWith(text, "warning");
});
