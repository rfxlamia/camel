import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { api } from "../../api";
import type { TrackerProject, WorkItem } from "../../types";
import { useSidebarProjectRows } from "./sidebarProjectRows";

const { cards, tracker } = vi.hoisted(() => ({
	cards: vi.fn(() => () => {}),
	tracker: vi.fn(() => () => {}),
}));
vi.mock("../../features/board", () => ({
	useBoard: () => ({
		subscribeCardEvents: cards,
		subscribeTrackerEvents: tracker,
		connectionRevision: 0,
	}),
}));

it("patches sidebar progress for a single-row edit or delete without reloading the list", async () => {
	const card = {
		id: 1,
		key: "W-1",
		projectId: 7,
		source: "board",
		version: 1,
		status: { category: "started" },
	} as WorkItem;
	const task = { ...card, id: 2, key: "W-2", source: "tracker" } as WorkItem;
	const projects = vi
		.spyOn(api, "listTrackerProjects")
		.mockResolvedValue([{ id: 7 } as TrackerProject]);
	const list = vi.spyOn(api, "listWorkItems").mockResolvedValue([card, task]);
	const one = vi.spyOn(api, "getWorkItem").mockResolvedValue({
		...card,
		version: 2,
		status: { ...card.status, category: "completed" },
	});
	try {
		const { result } = renderHook(() => useSidebarProjectRows(5));
		await waitFor(() =>
			expect(result.current[0]?.progress).toMatchObject({
				total: 2,
				completed: 0,
			}),
		);
		type Handler = (event: {
			type: string;
			trackerItemId?: number;
			payload?: { key: string };
		}) => void;
		const [emitCard] = cards.mock.calls[0] as unknown as [Handler];
		const [emitTracker] = tracker.mock.calls[0] as unknown as [Handler];
		act(() => emitCard({ type: "card.updated", payload: { key: card.key } }));
		await waitFor(() =>
			expect(result.current[0]?.progress).toMatchObject({
				total: 2,
				completed: 1,
			}),
		);
		act(() => emitTracker({ type: "tracker.deleted", trackerItemId: task.id }));
		expect(result.current[0]?.progress).toMatchObject({
			total: 1,
			completed: 1,
		});
		expect(list).toHaveBeenCalledTimes(1);
		expect(one).toHaveBeenCalledWith(5, card.key);
	} finally {
		projects.mockRestore();
		list.mockRestore();
		one.mockRestore();
	}
});
