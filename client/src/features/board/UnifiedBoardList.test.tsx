import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { PropsWithChildren, ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../../api";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import type { WorkItem } from "../tracker";
import { UnifiedBoardList } from "./UnifiedBoardList";

afterEach(cleanup);

function ToastProbe() {
	const toast = useToastState();
	return toast && <div role="status">{toast.message}</div>;
}

function ListProviders({ children }: PropsWithChildren) {
	return (
		<MemoryRouter>
			<ToastProvider>
				{children}
				<ToastProbe />
			</ToastProvider>
		</MemoryRouter>
	);
}

function renderList(element: ReactElement) {
	return render(element, { wrapper: ListProviders });
}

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
		renderList(<UnifiedBoardList workspaceId={7} board={board} />);
		await screen.findByText("Initial");
		const emitCard = cards.mock.calls[0] as unknown as [
			(event: { type: string }) => void,
		];
		const emitTracker = tracker.mock.calls[0] as unknown as [
			(event: { type: string }) => void,
		];
		act(() => {
			emitCard[0]({ type: "card.created" });
			emitTracker[0]({ type: "tracker.created" });
		});
		await act(async () => older.resolve([row(1, "Intermediate")]));
		await act(async () => newer.resolve([row(2, "Current"), row(3, "Other")]));
		await act(async () => emitCard[0]({ type: "card.created" }));
		expect(screen.getAllByText("Current")).toHaveLength(1);
		expect(screen.getAllByText("Other")).toHaveLength(1);
		expect(screen.queryByText("Stale")).toBeNull();
		expect(screen.getByRole("status").textContent).toBe(
			"Couldn't refresh tasks.",
		);
		expect(request.mock.calls).toEqual([[7], [7], [7], [7]]);
	} finally {
		request.mockRestore();
	}
});

it("groups physical columns separately from status", async () => {
	const status = { id: 1, name: "Started", position: 1 };
	const request = vi.spyOn(api, "listWorkItems").mockResolvedValue([
		{
			...row(1, "Review board"),
			status,
			source: "board",
			columnId: 1,
			columnName: "Doing",
			projectId: 5,
		},
		{
			...row(2, "Review other"),
			status,
			source: "board",
			columnId: 2,
			columnName: "Doing",
			projectId: 5,
		},
		{
			...row(3, "Review tracker"),
			status,
			source: "tracker",
			description: "secret needle",
		},
	] as WorkItem[]);
	const unsubscribe = () => () => {};
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: unsubscribe,
					subscribeTrackerEvents: unsubscribe,
				}}
			/>,
		);
		await screen.findByText("Review tracker");
		expect(
			screen.getByRole("link", { name: /Review board/ }).getAttribute("href"),
		).toBe("/board/card/1");
		expect(
			screen.getByRole("link", { name: /Review tracker/ }).getAttribute("href"),
		).toBe("/tracker/W-3");
		expect(screen.getAllByRole("heading", { name: "Doing" })).toHaveLength(2);
		expect(screen.getByRole("heading", { name: "Tanpa kolom" })).toBeTruthy();
		const select = screen.getByRole("combobox", { name: "Group by" });
		fireEvent.change(select, { target: { value: "status" } });
		expect(screen.getAllByRole("heading", { name: "Started" })).toHaveLength(1);
		fireEvent.change(select, { target: { value: "project" } });
		expect(screen.getByRole("heading", { name: "Project #5" })).toBeTruthy();
		fireEvent.change(select, { target: { value: "priority" } });
		expect(screen.getByRole("heading", { name: "No priority" })).toBeTruthy();
		expect(screen.queryByRole("searchbox")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "No priority" }));
		expect(screen.queryByRole("link", { name: /Review tracker/ })).toBeNull();
		fireEvent.change(select, { target: { value: "column" } });
		expect(screen.getByRole("link", { name: /Review tracker/ })).toBeTruthy();
		expect(request).toHaveBeenCalledExactlyOnceWith(7);
	} finally {
		request.mockRestore();
	}
});

it("exposes group counts and row due dates to assistive technology (#444)", async () => {
	const status = { id: 1, name: "Started", position: 1 };
	const request = vi.spyOn(api, "listWorkItems").mockResolvedValue([
		{
			...row(1, "Dated card"),
			status,
			source: "board",
			columnId: 1,
			columnName: "Doing",
			dueDate: "2026-08-06",
		},
		{
			...row(2, "Undated card"),
			status,
			source: "board",
			columnId: 1,
			columnName: "Doing",
			dueDate: null,
		},
		{ ...row(3, "Loose tracker"), status, source: "tracker", endDate: null },
	] as WorkItem[]);
	const unsubscribe = () => () => {};
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: unsubscribe,
					subscribeTrackerEvents: unsubscribe,
				}}
			/>,
		);
		await screen.findByText("Loose tracker");
		expect(
			screen.getByRole("button", { name: "Doing", description: "2 tasks" }),
		).toBeTruthy();
		expect(
			screen.getByRole("button", {
				name: "Tanpa kolom",
				description: "1 task",
			}),
		).toBeTruthy();
		const dated = screen.getByTestId("tracker-row-W-1").querySelector("time");
		expect(dated?.getAttribute("datetime")).toBe("2026-08-06");
		const undated = screen.getByTestId("tracker-row-W-2").querySelector("time");
		expect(undated?.hasAttribute("datetime")).toBe(false);
	} finally {
		request.mockRestore();
	}
});

it("reloads once when the Board refresh settles", async () => {
	const request = vi
		.spyOn(api, "listWorkItems")
		.mockResolvedValueOnce([row(1, "Before move")])
		.mockResolvedValueOnce([row(1, "After move")]);
	const subscribe = () => () => {};
	const board = {
		refreshTick: 0,
		connectionRevision: 0,
		subscribeCardEvents: subscribe,
		subscribeTrackerEvents: subscribe,
	};
	try {
		const { rerender } = renderList(
			<UnifiedBoardList workspaceId={7} board={board} />,
		);
		await screen.findByText("Before move");
		expect(request).toHaveBeenCalledExactlyOnceWith(7);
		rerender(
			<UnifiedBoardList workspaceId={7} board={{ ...board, refreshTick: 1 }} />,
		);
		await screen.findByText("After move");
		expect(request.mock.calls).toEqual([[7], [7]]);
	} finally {
		request.mockRestore();
	}
});

it("offers task creation in a named project group", async () => {
	const request = vi
		.spyOn(api, "listWorkItems")
		.mockResolvedValue([{ ...row(1, "Project task"), projectId: 5 }]);
	const subscribe = () => () => {};
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: subscribe,
					subscribeTrackerEvents: subscribe,
				}}
			/>,
		);
		await screen.findByText("Project task");
		expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
		fireEvent.change(screen.getByRole("combobox", { name: "Group by" }), {
			target: { value: "project" },
		});
		expect(screen.getByRole("button", { name: "New task" })).toBeTruthy();
	} finally {
		request.mockRestore();
	}
});

it("opens the existing metadata controls without changing the detail link", async () => {
	const request = vi
		.spyOn(api, "listWorkItems")
		.mockResolvedValue([
			{ ...row(1, "Board task"), source: "board", labels: [], assignees: [] },
		]);
	const subscribe = () => () => {};
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: subscribe,
					subscribeTrackerEvents: subscribe,
				}}
			/>,
		);
		await screen.findByText("Board task");
		fireEvent.click(
			screen.getByRole("button", { name: "More properties for W-1" }),
		);
		expect(
			screen.getByRole("dialog", { name: "More properties for W-1" }),
		).toBeTruthy();
		expect(
			screen.getByRole("link", { name: /Board task/ }).getAttribute("href"),
		).toBe("/board/card/1");
	} finally {
		request.mockRestore();
	}
});

it.each([
	"board",
	"tracker",
] as const)("rolls back rejected priority edits on %s rows", async (source) => {
	const low = {
		id: 1,
		kind: "priority",
		name: "Low",
		position: 1,
		colour: "",
	} as const;
	const high = { ...low, id: 2, name: "High", position: 2 };
	const item = {
		...row(1, "Task to edit"),
		source,
		version: 7,
		priority: low,
		labels: [],
		assignees: [],
	};
	const request = vi.spyOn(api, "listWorkItems").mockResolvedValue([item]);
	const error =
		source === "board"
			? new ApiError("Stale version", 409, "version_conflict")
			: new Error("Offline");
	const saveCard = vi.spyOn(api, "updateCard").mockRejectedValue(error);
	const saveItem = vi.spyOn(api, "updateWorkItem").mockRejectedValue(error);
	const subscribe = () => () => {};
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				priorities={[low, high]}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: subscribe,
					subscribeTrackerEvents: subscribe,
				}}
			/>,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "More properties for W-1" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Priority: Low" }));
		fireEvent.click(screen.getByRole("option", { name: "High" }));
		await screen.findByText(
			source === "board"
				? "Someone else updated this item first — refreshed."
				: "Couldn't change the priority. Check your connection and try again.",
		);
		expect(screen.getByRole("button", { name: "Priority: Low" })).toBeTruthy();
		if (source === "board") {
			expect(saveCard).toHaveBeenCalledWith(7, 1, {
				priorityId: 2,
				version: 7,
			});
			expect(saveItem).not.toHaveBeenCalled();
			expect(request).toHaveBeenCalledTimes(2);
		} else {
			expect(saveItem).toHaveBeenCalledWith(7, "W-1", {
				priorityId: 2,
				version: 7,
			});
			expect(saveCard).not.toHaveBeenCalled();
		}
	} finally {
		request.mockRestore();
		saveCard.mockRestore();
		saveItem.mockRestore();
	}
});

it("keeps a saved priority when an older snapshot arrives after settlement", async () => {
	const low = {
		id: 1,
		kind: "priority",
		name: "Low",
		position: 1,
		colour: "",
	} as const;
	const high = { ...low, id: 2, name: "High" };
	const item = {
		...row(1, "Task"),
		source: "tracker" as const,
		version: 7,
		priority: low,
		assignees: [],
		labels: [],
	};
	const stale = deferredRows();
	const request = vi
		.spyOn(api, "listWorkItems")
		.mockResolvedValueOnce([item])
		.mockReturnValueOnce(stale.promise);
	const save = vi.spyOn(api, "updateWorkItem").mockResolvedValue({
		...item,
		priority: high,
		version: 8,
	});
	type CardSubscription = React.ComponentProps<
		typeof UnifiedBoardList
	>["board"]["subscribeCardEvents"];
	let refresh: Parameters<CardSubscription>[0] | undefined;
	const board = {
		connectionRevision: 0,
		subscribeCardEvents: (callback: Parameters<CardSubscription>[0]) => {
			refresh = callback;
			return () => {};
		},
		subscribeTrackerEvents: () => () => {},
	};
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				board={board}
				priorities={[low, high]}
			/>,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "More properties for W-1" }),
		);
		act(() =>
			refresh?.({ type: "card.created" } as Parameters<
				NonNullable<typeof refresh>
			>[0]),
		);
		fireEvent.click(screen.getByRole("button", { name: "Priority: Low" }));
		fireEvent.click(screen.getByRole("option", { name: "High" }));
		await screen.findByRole("button", { name: "Priority: High" });
		await act(async () => stale.resolve([item]));
		expect(screen.getByRole("button", { name: "Priority: High" })).toBeTruthy();
		expect(save).toHaveBeenCalledWith(7, "W-1", { priorityId: 2, version: 7 });
	} finally {
		request.mockRestore();
		save.mockRestore();
	}
});

it.each([
	"move",
	"wip",
	"columnless",
] as const)("uses the server result for status: %s", async (scenario) => {
	const backlog = {
		id: 1,
		kind: "status",
		name: "Backlog",
		position: 1,
		colour: "",
	} as const;
	const done = { ...backlog, id: 2, name: "Done" };
	const item: WorkItem = {
		...row(1, "Status task"),
		labels: [],
		assignees: [],
		priority: null,
		...(scenario === "columnless" ? {} : { columnId: 7, columnName: "To do" }),
		source: scenario === "columnless" ? "tracker" : "board",
		status: backlog,
		version: 7,
	};
	const request = vi.spyOn(api, "listWorkItems").mockResolvedValue([item]);
	const update = vi.spyOn(api, "updateWorkItem");
	if (scenario === "wip") {
		update.mockRejectedValue(
			new ApiError("WIP limit reached for this column", 409),
		);
	} else {
		update.mockResolvedValue({
			...item,
			...(scenario === "move" ? { columnId: 8, columnName: "Finished" } : {}),
			status: done,
			version: 8,
		});
	}
	const subscribe = () => () => {};
	const moveColumn = vi.fn();
	try {
		renderList(
			<UnifiedBoardList
				workspaceId={7}
				statuses={[backlog, done]}
				onColumnChange={moveColumn}
				columns={
					scenario === "columnless"
						? []
						: ([
								{
									id: 7,
									title: "To do",
									cards: [{ id: 1, title: item.title, version: 7 }],
								},
							] as unknown as React.ComponentProps<
								typeof UnifiedBoardList
							>["columns"])
				}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: subscribe,
					subscribeTrackerEvents: subscribe,
				}}
			/>,
		);
		const statusButton = await screen.findByRole("button", {
			name: "Status for W-1: Backlog",
		});
		expect(statusButton.textContent).not.toContain("Backlog");
		expect(
			screen.queryByRole("button", { name: /Change column for/ }),
		).toBeNull();
		if (scenario !== "columnless") {
			fireEvent.click(
				screen.getByRole("button", { name: "More properties for W-1" }),
			);
			fireEvent.click(
				screen.getByRole("button", { name: /Change column for/ }),
			);
			fireEvent.keyDown(
				screen.getByRole("combobox", { name: "Change column…" }),
				{ key: "Escape" },
			);
			fireEvent.click(
				screen.getByRole("button", { name: "Close properties panel" }),
			);
		}
		fireEvent.click(
			await screen.findByRole("button", { name: "Status for W-1: Backlog" }),
		);
		fireEvent.click(screen.getByRole("option", { name: "Done" }));
		if (scenario === "wip") {
			await screen.findByText("WIP limit reached for this column");
			expect(screen.getByRole("heading", { name: "To do" })).toBeTruthy();
			expect(
				screen.getByRole("button", { name: "Status for W-1: Backlog" }),
			).toBeTruthy();
		} else {
			await screen.findByRole("heading", {
				name: scenario === "move" ? "Finished" : "Tanpa kolom",
			});
			expect(
				screen.getByRole("button", { name: "Status for W-1: Done" }),
			).toBeTruthy();
		}
		expect(update).toHaveBeenCalledWith(7, "W-1", { statusId: 2, version: 7 });
		expect(moveColumn).not.toHaveBeenCalled();
	} finally {
		request.mockRestore();
		update.mockRestore();
	}
});

it("patches edits and removes deleted rows through both event streams", async () => {
	const card = {
		...row(1, "Board before"),
		source: "board",
		version: 1,
	} as WorkItem;
	const task = {
		...row(2, "Tracker before"),
		source: "tracker",
		version: 1,
	} as WorkItem;
	const request = vi
		.spyOn(api, "listWorkItems")
		.mockResolvedValue([card, task]);
	const one = vi
		.spyOn(api, "getWorkItem")
		.mockResolvedValueOnce({ ...card, title: "Board after", version: 2 })
		.mockResolvedValueOnce({ ...task, title: "Tracker after", version: 2 });
	const cards = vi.fn(() => () => {});
	const tracker = vi.fn(() => () => {});
	const board = {
		connectionRevision: 0,
		refreshTick: 0,
		listRefreshTick: 0,
		subscribeCardEvents: cards,
		subscribeTrackerEvents: tracker,
	};
	try {
		const view = renderList(<UnifiedBoardList workspaceId={7} board={board} />);
		await screen.findByText("Board before");
		type Dispatch = (event: {
			type: string;
			payload?: unknown;
			trackerItemId?: number;
		}) => void;
		const [emitCard] = cards.mock.calls[0] as unknown as [Dispatch];
		const [emitTracker] = tracker.mock.calls[0] as unknown as [Dispatch];
		act(() => {
			emitCard({ type: "card.updated", payload: { key: card.key } });
			emitTracker({ type: "tracker.updated", trackerItemId: task.id });
		});
		await screen.findByText("Board after");
		await screen.findByText("Tracker after");
		act(() => {
			emitCard({ type: "card.deleted", payload: { key: card.key } });
			emitTracker({ type: "tracker.deleted", trackerItemId: task.id });
		});
		expect(screen.queryByText("Board after")).toBeNull();
		expect(screen.queryByText("Tracker after")).toBeNull();
		view.rerender(
			<UnifiedBoardList workspaceId={7} board={{ ...board, refreshTick: 1 }} />,
		);
		expect(request).toHaveBeenCalledTimes(1);
		expect(one.mock.calls).toEqual([
			[7, card.key],
			[7, task.key],
		]);
		view.rerender(
			<UnifiedBoardList
				workspaceId={7}
				board={{ ...board, connectionRevision: 1 }}
			/>,
		);
		expect(request).toHaveBeenCalledTimes(2);
		await act(async () => {});
		expect(screen.queryByText("Board before")).toBeNull();
		expect(screen.queryByText("Tracker before")).toBeNull();
	} finally {
		request.mockRestore();
		one.mockRestore();
	}
});

describe("Subtasks (#476)", () => {
	const status = {
		id: 1,
		kind: "status",
		name: "Backlog",
		position: 1,
		category: "backlog",
	};
	const task = {
		...row(1, "Launch"),
		status,
		source: "board",
		version: 1,
		subtasks: { done: 1, total: 2, canceled: 1 },
	} as WorkItem;
	const subtask = { ...row(2, "Copy"), status, assignees: [] } as unknown;
	type Emit = (event: Record<string, unknown>) => void;
	let emitCard: Emit;
	const board = {
		connectionRevision: 0,
		subscribeCardEvents: (handler: Emit) => {
			handlers.add(handler);
			return () => handlers.delete(handler);
		},
		subscribeTrackerEvents: () => () => {},
	};
	const handlers = new Set<Emit>();
	emitCard = (event) => {
		for (const handler of [...handlers]) handler(event);
	};
	const list = () => (
		<UnifiedBoardList workspaceId={7} board={board as never} />
	);
	const toggle = (name = "Subtasks of W-1: 1 of 2 done, 1 canceled") =>
		screen.findByRole("button", { name });

	afterEach(() => {
		vi.restoreAllMocks();
		handlers.clear();
	});

	it("expands a Task into its Subtasks and collapses it again", async () => {
		vi.spyOn(api, "listWorkItems").mockResolvedValue([task, row(3, "Plain")]);
		const load = vi
			.spyOn(api, "listSubtasks")
			.mockResolvedValue([subtask as WorkItem]);
		const { rerender } = renderList(list());
		const button = await toggle();
		expect(button.tagName).toBe("BUTTON");
		expect(button.getAttribute("aria-expanded")).toBe("false");
		expect(load).not.toHaveBeenCalled();
		expect(
			screen.queryByRole("button", { name: /Subtasks of W-3/ }),
		).toBeNull();
		fireEvent.click(button);
		const link = await screen.findByRole("link", { name: /W-2 Copy/ });
		expect(link.getAttribute("href")).toBe("/tracker/W-2");
		expect(button.getAttribute("aria-expanded")).toBe("true");
		expect(
			document
				.getElementById(button.getAttribute("aria-controls")!)
				?.contains(link),
		).toBe(true);
		rerender(list());
		expect(load).toHaveBeenCalledTimes(1);
		fireEvent.click(button);
		expect(screen.queryByRole("link", { name: /W-2 Copy/ })).toBeNull();
	});

	it("follows a Subtask's events without giving it a row", async () => {
		const load = vi.spyOn(api, "listWorkItems").mockResolvedValue([task]);
		renderList(list());
		await toggle();
		load.mockResolvedValue([
			{ ...task, subtasks: { done: 1, total: 3, canceled: 1 } },
		]);
		act(() =>
			emitCard({
				type: "card.created",
				cardId: 4,
				payload: { key: "W-4", parentId: 1 },
			}),
		);
		await toggle("Subtasks of W-1: 1 of 3 done, 1 canceled");
		expect(screen.getAllByTestId(/^tracker-row-/)).toHaveLength(1);
		load.mockResolvedValue([task]);
		act(() =>
			emitCard({ type: "card.deleted", cardId: 4, payload: { key: "W-4" } }),
		);
		await toggle();
	});
});
