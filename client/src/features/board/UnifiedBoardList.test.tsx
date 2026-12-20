import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { api } from "../../api";
import type { WorkItem } from "../tracker";
import { UnifiedBoardList } from "./UnifiedBoardList";

function deferredRows() {
	let resolve!: (rows: WorkItem[]) => void;
	const promise = new Promise<WorkItem[]>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

function row(id: number, title: string) {
	return { id, key: `W-${id}`, title } as WorkItem;
}

it("refreshes from both event families and drops older responses", async () => {
	const older = deferredRows();
	const newer = deferredRows();
	const request = vi
		.spyOn(api, "listWorkItems")
		.mockResolvedValueOnce([row(1, "Initial")])
		.mockReturnValueOnce(older.promise)
		.mockReturnValueOnce(newer.promise)
		.mockRejectedValueOnce(new Error("Offline"));
	const cards = vi.fn(() => () => {});
	const tracker = vi.fn(() => () => {});
	const board = {
		connectionRevision: 0,
		subscribeCardEvents: cards,
		subscribeTrackerEvents: tracker,
	};
	try {
		render(<UnifiedBoardList workspaceId={7} board={board} />);
		await screen.findByText("Initial");
		const emitCard = cards.mock.calls[0] as unknown as [() => void];
		const emitTracker = tracker.mock.calls[0] as unknown as [() => void];
		act(() => {
			emitCard[0]();
			emitTracker[0]();
		});
		await act(async () => newer.resolve([row(2, "Current"), row(3, "Other")]));
		await act(async () => older.resolve([row(1, "Stale")]));
		await act(async () => emitCard[0]());
		expect(screen.getAllByText("Current")).toHaveLength(1);
		expect(screen.getAllByText("Other")).toHaveLength(1);
		expect(screen.queryByText("Stale")).toBeNull();
		expect(request.mock.calls).toEqual([[7], [7], [7], [7]]);
	} finally {
		request.mockRestore();
	}
});
