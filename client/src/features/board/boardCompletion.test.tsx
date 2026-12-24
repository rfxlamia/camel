// Board moves and the trash against the real API client and prompt host (#476).
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import {
	act,
	cleanup,
	fireEvent,
	renderHook,
	screen,
	waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import {
	doneTask,
	previewOf,
	renderPromptHost,
	serveWorkItems,
	statusOf,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import type { Card, Column } from "../../types";
import { useBoardDragInteractions } from "./useBoardDragInteractions";

afterEach(() => {
	cleanup();
	stopServingWorkItems();
});

const card = {
	id: 8,
	key: "CA-8",
	columnId: 1,
	version: 6,
	position: 1,
	status: statusOf("started"),
	checklist: { done: 1, total: 3 },
	parent: { id: 2, key: "CA-2", title: "Dark mode" },
} as unknown as Card;
const doneCard = {
	...card,
	columnId: 2,
	version: 7,
	status: statusOf("completed"),
};
const columnsWith = (first: Card[], second: Card[]) =>
	[
		{ id: 1, title: "Doing", cards: first },
		{ id: 2, title: "Done", cards: second },
	] as unknown as Column[];

function board(initial: Column[]) {
	const showToast = vi.fn();
	const { result } = renderHook(() => {
		const [columns, setColumns] = useState<Column[] | null>(initial);
		const drag = useBoardDragInteractions({
			activeWorkspaceId: 7,
			board: {
				columns,
				setColumns,
				refresh: async () => {},
				cancelScheduledRefresh: () => {},
			} as never,
			showToast,
		});
		return { ...drag, columns };
	});
	return { result, showToast };
}

type View = ReturnType<typeof board>["result"];

const pickColumn = (result: View, moved: Card, to: number) =>
	result.current.changeColumn(moved, to);
/** Drags across as dnd-kit reports it: start, over the other column, drop. */
function dragTo(result: View, moved: Card, to: number) {
	const active = { id: `card-${moved.id}` };
	const over = { id: `col-${to}` };
	act(() => result.current.onDragStart({ active } as DragStartEvent));
	act(() => result.current.onDragOver({ active, over } as never));
	return result.current.onDragEnd({ active, over } as DragEndEvent);
}

const finish = (moving: Promise<unknown>) =>
	act(async () => {
		await moving;
	});

describe.each([
	["a picked column", pickColumn],
	["a drag", dragTo],
])("moving a card by %s", (_how, move) => {
	it("warns about the checklist and offers to complete the Task", async () => {
		const calls = serveWorkItems(({ method }) => ({
			body:
				method === "POST"
					? doneCard
					: makeWorkItem({
							id: 2,
							key: "CA-2",
							status: statusOf("started"),
							subtasks: { done: 1, total: 1, canceled: 0 },
						}),
		}));
		renderPromptHost();
		const { result } = board(columnsWith([card], []));
		await finish(move(result, card, 2));
		expect(calls[0]).toMatchObject({
			path: "/cards/8/move",
			body: { toColumnId: 2, version: 6 },
		});
		const offer = await screen.findByRole("dialog", { name: "Complete CA-2?" });
		expect(offer.textContent).toContain(
			"CA-8 is done with 2 unchecked checklist items.",
		);
	});

	it("puts the card back when the member does not reopen its Task", async () => {
		const calls = serveWorkItems(() => previewOf(doneTask));
		renderPromptHost();
		const { result, showToast } = board(columnsWith([], [doneCard]));
		const moving = move(result, doneCard, 1);
		await act(async () =>
			fireEvent.click(await screen.findByRole("button", { name: "Cancel" })),
		);
		await finish(moving);
		expect(calls).toHaveLength(1);
		expect(showToast).toHaveBeenCalledExactlyOnceWith(
			"Nothing was changed.",
			"warning",
		);
		expect(result.current.columns?.[1].cards.map(({ id }) => id)).toEqual([8]);
	});

	it("says how many Subtasks are open, not that a column is full", async () => {
		const reason = "1 Subtask is still open. Complete or cancel it first.";
		serveWorkItems(() => ({
			status: 409,
			body: { error: reason, code: "open_subtasks" },
		}));
		const { result, showToast } = board(columnsWith([card], []));
		await finish(move(result, card, 2));
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledExactlyOnceWith(reason, "warning"),
		);
	});
});
