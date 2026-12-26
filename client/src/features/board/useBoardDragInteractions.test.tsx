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

it("moves a guest card within its own workflow and puts no snapshot back (#472)", async () => {
	apiMock.moveCard.mockResolvedValue({ id: 20, columnId: 4 } as never);
	const card = { id: 20, columnId: 3, version: 2, title: "G" } as Card;
	const columns = [
		{ id: 1, title: "Done", isDone: true, cards: [] },
	] as unknown as Column[];
	const setColumns = vi.fn();
	const board = {
		columns,
		guests: [card],
		guestColumns: [
			{ id: 3, position: 1, projectId: 9, statusRole: "todo", title: "Open" },
			{ id: 4, position: 2, projectId: 9, isDone: true, title: "Shipped" },
		],
		setColumns,
		refresh: vi.fn(async () => {}),
		cancelScheduledRefresh: vi.fn(),
		deleteCard: vi.fn(),
	};
	const { result } = renderHook(() =>
		useBoardDragInteractions({
			activeWorkspaceId: 7,
			board: board as never,
			showToast: vi.fn(),
		}),
	);
	const active = { id: "card-20" };
	act(() => result.current.onDragStart({ active } as never));
	expect(result.current.activeCard).toBe(card);
	await act(async () => {
		await result.current.onDragEnd({ active, over: null } as never);
	});
	expect(setColumns).not.toHaveBeenCalled();

	await act(async () => {
		await result.current.onDragEnd({ active, over: { id: "col-1" } } as never);
	});
	expect(apiMock.moveCard).toHaveBeenCalledExactlyOnceWith(7, 20, {
		toColumnId: 4,
		index: 0,
		version: 2,
	});
});

/** Columns that change as the hook writes them. */
function movingBoard(card: Card) {
	const board = {
		columns: [
			{ id: 1, title: "Backlog", cards: [card] },
			{ id: 2, title: "Doing", cards: [] },
		] as unknown as Column[],
		setColumns: (next: Column[] | ((cols: Column[]) => Column[])) => {
			board.columns = typeof next === "function" ? next(board.columns) : next;
		},
		refresh: vi.fn(async () => {}),
		cancelScheduledRefresh: vi.fn(),
	};
	return board;
}
const titles = (columns: Column[]) =>
	columns.map((column) => column.cards.map((card) => card.id));

it.each([
	"drag",
	"picker",
])("puts the card back and loads the current columns when the workflow changed: %s (#472)", async (path) => {
	const sentence =
		"That column is not part of this project's workflow. Reload and try again.";
	apiMock.moveCard.mockRejectedValue(
		new ApiError(sentence, 409, "column_outside_workflow"),
	);
	const card = { id: 5, columnId: 1, version: 3, position: 1 } as Card;
	const board = movingBoard(card);
	const showToast = vi.fn();
	const { result, rerender } = renderHook(() =>
		useBoardDragInteractions({
			activeWorkspaceId: 7,
			board: board as never,
			showToast,
		}),
	);
	if (path === "picker") {
		await act(async () => {
			await result.current.changeColumn(card, 2);
		});
	} else {
		const active = { id: "card-5" };
		const over = { id: "col-2" };
		act(() => result.current.onDragStart({ active } as never));
		act(() => result.current.onDragOver({ active, over } as never));
		rerender();
		expect(titles(board.columns)).toEqual([[], [5]]);
		await act(async () => {
			await result.current.onDragEnd({ active, over } as never);
		});
	}
	expect(apiMock.moveCard).toHaveBeenCalledOnce();
	expect(titles(board.columns)).toEqual([[5], []]);
	expect(showToast).toHaveBeenCalledExactlyOnceWith(sentence, "warning");
	expect(board.refresh).toHaveBeenCalled();
});
