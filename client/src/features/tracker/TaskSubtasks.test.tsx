import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock } = vi.hoisted(() => ({
	apiMock: { listSubtasks: vi.fn(), createSubtask: vi.fn() },
}));
vi.mock("../../api", () => ({ api: apiMock }));

import { ApiError } from "../../shared/apiRequest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import { TaskSubtasks } from "./TaskSubtasks";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type { TrackerStatusCategory, WorkItem } from "./trackerTypes";

const subtask = (
	id: number,
	title: string,
	category: TrackerStatusCategory = "backlog",
) =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		title,
		source: "board",
		status: {
			id: 1,
			kind: "status",
			name: category === "completed" ? "Done" : "Backlog",
			position: 1,
			colour: "x",
			category,
		},
	});

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

let emitCard: (event: LiveItemEvent) => void;
let emitTracker: (event: LiveItemEvent) => void;
const subscribeCardEvents = (handler: typeof emitCard) => {
	emitCard = handler;
	return () => {};
};
const subscribeTrackerEvents = (handler: typeof emitTracker) => {
	emitTracker = handler;
	return () => {};
};

const view = ({ id = 10, workspaceId = 7, connectionRevision = 0 } = {}) => (
	<MemoryRouter>
		<TaskSubtasks
			source={{
				workspaceId,
				subscribeCardEvents,
				subscribeTrackerEvents,
				connectionRevision,
			}}
			task={{ id, key: `CA-${id}` }}
		/>
	</MemoryRouter>
);
const field = () =>
	screen.getByRole<HTMLInputElement>("textbox", { name: "Add a Subtask" });
const type = (value: string) =>
	fireEvent.change(field(), { target: { value } });
const submit = () => fireEvent.submit(field().closest("form")!);

beforeEach(() => {
	apiMock.listSubtasks.mockResolvedValue([subtask(11, "Copy")]);
	apiMock.createSubtask.mockResolvedValue(subtask(12, "Images"));
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("TaskSubtasks", () => {
	it("shows no estimates outside the Task page (#410)", async () => {
		apiMock.listSubtasks.mockResolvedValue([
			{ ...subtask(11, "Copy"), estimate: { minutes: 45, missing: 0 } },
		]);
		render(view());
		await screen.findByText("Copy");
		expect(screen.queryByText(/45m|stimated/)).toBeNull();
	});

	it("shows key, title, status, assignees and progress without canceled ones", async () => {
		apiMock.listSubtasks.mockResolvedValue([
			subtask(11, "Copy", "completed"),
			subtask(12, "Images"),
			subtask(13, "Video", "canceled"),
		]);
		render(view());
		const link = await screen.findByRole("link", {
			name: "CA-11 Copy Done Assigned to Alice",
		});
		expect(link.getAttribute("href")).toBe("/tracker/CA-11");
		expect(screen.getAllByRole("listitem")).toHaveLength(3);
		expect(screen.getByText("Subtasks: 1 of 2 done, 1 canceled")).toBeTruthy();
	});

	it("counts canceled Subtasks when there are no others", async () => {
		apiMock.listSubtasks.mockResolvedValue([subtask(11, "Copy", "canceled")]);
		render(view());
		expect(
			await screen.findByText("Subtasks: 0 of 0 done, 1 canceled"),
		).toBeTruthy();
	});

	it("adds one Subtask for a double Enter, then clears the field and keeps the focus", async () => {
		render(view());
		await screen.findByRole("link", { name: /Copy/ });
		apiMock.listSubtasks.mockResolvedValue([
			subtask(11, "Copy"),
			subtask(12, "Images"),
		]);
		field().focus();
		type("  Images ");
		submit();
		submit();
		await screen.findByRole("link", { name: /Images/ });
		expect(apiMock.createSubtask.mock.calls).toEqual([
			[7, "CA-10", { title: "Images" }],
		]);
		expect(field().value).toBe("");
		expect(document.activeElement).toBe(field());
	});

	it("adds with the button and ignores an empty title", async () => {
		render(view());
		await screen.findByRole("link", { name: /Copy/ });
		const button = screen.getByRole("button", { name: "Add" });
		fireEvent.click(button);
		expect(apiMock.createSubtask).not.toHaveBeenCalled();
		type("Images");
		fireEvent.click(button);
		await waitFor(() => expect(field().value).toBe(""));
		expect(apiMock.createSubtask).toHaveBeenCalledTimes(1);
	});

	it("shows why the server refused and keeps the text", async () => {
		apiMock.createSubtask.mockRejectedValue(
			new ApiError("Backlog is full.", 409),
		);
		render(view());
		await screen.findByRole("link", { name: /Copy/ });
		type("Images");
		submit();
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Backlog is full.",
		);
		expect(field().value).toBe("Images");
	});

	it("offers to try a failed load again", async () => {
		apiMock.listSubtasks.mockRejectedValueOnce(new Error("Offline"));
		render(view());
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
		expect(await screen.findByRole("link", { name: /Copy/ })).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it.each<[string, () => typeof emitCard, LiveItemEvent]>([
		[
			"a new Subtask",
			() => emitCard,
			{ type: "card.created", payload: { key: "CA-12", parentId: 10 } },
		],
		[
			"a change by key",
			() => emitCard,
			{ type: "card.updated", payload: { key: "CA-11" } },
		],
		[
			"a change by card id",
			() => emitCard,
			{ type: "card.updated", cardId: 11 },
		],
		[
			"a change of an unplaced Subtask",
			() => emitTracker,
			{ type: "tracker.updated", trackerItemId: 11 },
		],
		[
			"a deletion",
			() => emitCard,
			{ type: "card.deleted", payload: { key: "CA-11" } },
		],
	])("follows %s", async (_name, emit, event) => {
		render(view());
		await screen.findByRole("link", { name: /Copy/ });
		apiMock.listSubtasks.mockResolvedValue([subtask(12, "Images")]);
		act(() => emit()(event));
		expect(await screen.findByRole("link", { name: /Images/ })).toBeTruthy();
		expect(screen.queryByRole("link", { name: /Copy/ })).toBeNull();
	});

	it("ignores another Task's events and a render without a change", async () => {
		const { rerender } = render(view());
		await screen.findByRole("link", { name: /Copy/ });
		act(() => {
			emitCard({ type: "card.created", payload: { key: "CA-9", parentId: 8 } });
			emitCard({ type: "card.updated", cardId: 9 });
			emitCard({ type: "comment.created", cardId: 11 });
		});
		rerender(view());
		expect(apiMock.listSubtasks).toHaveBeenCalledTimes(1);
	});

	it("loads once more after events during a load, and after a reconnect", async () => {
		const first = deferred<WorkItem[]>();
		apiMock.listSubtasks.mockReturnValueOnce(first.promise);
		const { rerender } = render(view());
		act(() => {
			emitCard({ type: "card.updated", cardId: 12 });
			emitCard({ type: "card.updated", cardId: 12 });
		});
		await act(async () => first.resolve([]));
		expect(await screen.findByRole("link", { name: /Copy/ })).toBeTruthy();
		expect(apiMock.listSubtasks).toHaveBeenCalledTimes(2);
		rerender(view({ connectionRevision: 1 }));
		await waitFor(() => expect(apiMock.listSubtasks).toHaveBeenCalledTimes(3));
	});

	it("drops a late answer for the previous Task", async () => {
		const late = deferred<WorkItem[]>();
		apiMock.listSubtasks.mockReturnValueOnce(late.promise);
		const { rerender } = render(view());
		apiMock.listSubtasks.mockResolvedValue([subtask(21, "Other")]);
		rerender(view({ id: 20 }));
		await screen.findByRole("link", { name: /Other/ });
		await act(async () => late.resolve([subtask(11, "Copy")]));
		expect(screen.queryByRole("link", { name: /Copy/ })).toBeNull();
		expect(screen.getByRole("link", { name: /Other/ })).toBeTruthy();
	});
});
