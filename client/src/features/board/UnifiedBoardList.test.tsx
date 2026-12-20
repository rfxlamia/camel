import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { PropsWithChildren, ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../api";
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
		expect(screen.getByRole("status").textContent).toBe(
			"Couldn't refresh tasks.",
		);
		expect(request.mock.calls).toEqual([[7], [7], [7], [7]]);
	} finally {
		request.mockRestore();
	}
});

it("searches titles and keys and groups physical columns separately from status", async () => {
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
		const search = screen.getByRole("searchbox", { name: "Search tasks" });
		fireEvent.change(search, { target: { value: " review " } });
		expect(screen.getAllByText(/^Review /)).toHaveLength(3);
		fireEvent.change(search, { target: { value: "W-" } });
		expect(screen.getAllByText(/^Review /)).toHaveLength(3);
		fireEvent.change(search, { target: { value: "secret needle" } });
		expect(screen.queryByText("Review tracker")).toBeNull();
		expect(screen.getByText("No tasks match your search.")).toBeTruthy();
		expect(request).toHaveBeenCalledExactlyOnceWith(7);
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
