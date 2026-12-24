import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock } = vi.hoisted(() => ({
	apiMock: { listSubtasks: vi.fn(), getItemEstimate: vi.fn() },
}));
vi.mock("../../api", () => ({ api: apiMock }));

import {
	backlogStatus,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { TaskBreakdown } from "./TaskBreakdown";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type { WorkItem } from "./trackerTypes";

let emitCard: (event: LiveItemEvent) => void;
let emitTracker: (event: LiveItemEvent) => void;
const estimate = (minutes: number) => ({
	source: "subtasks",
	minutes,
	missing: 0,
	sources: {
		assignees: { minutes: null, missing: 1 },
		subtasks: { minutes, missing: 0 },
	},
	token: String(minutes),
	canAsk: false,
	request: null,
	canManage: false,
	people: [],
	subtasks: [],
});
const source = {
	workspaceId: 7,
	subscribeCardEvents: (handler: typeof emitCard) => {
		emitCard = handler;
		return () => {};
	},
	subscribeTrackerEvents: (handler: typeof emitTracker) => {
		emitTracker = handler;
		return () => {};
	},
	connectionRevision: 0,
};
const projects = [makeProject({ id: 3, timeEstimatesEnabled: true })];
const view = (item: WorkItem, projectList = projects) => (
	<MemoryRouter>
		<TaskBreakdown
			source={source}
			workspaceId={7}
			item={item}
			statuses={[]}
			projects={projectList}
			userId={1}
			onChanged={() => {}}
		/>
	</MemoryRouter>
);
const show = (item: WorkItem) => render(view(item));
const task = makeWorkItem({
	id: 10,
	status: backlogStatus,
	key: "CA-10",
	projectId: 3,
});
const canceled = makeWorkItem({
	id: 11,
	key: "CA-11",
	title: "Copy",
	status: {
		id: 1,
		kind: "status",
		name: "Canceled",
		position: 1,
		colour: "x",
		category: "canceled",
	},
});

beforeEach(() => {
	apiMock.listSubtasks.mockResolvedValue([canceled]);
	apiMock.getItemEstimate.mockResolvedValue(estimate(30));
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("TaskBreakdown", () => {
	it("follows its Subtasks' changes, also of a canceled one", async () => {
		show(task);
		await screen.findByText("30m");
		await screen.findByText("Copy");
		expect(apiMock.getItemEstimate).toHaveBeenCalledTimes(1);

		const events: [string, () => void][] = [
			["status", () => emitCard({ type: "card.moved", cardId: 11 })],
			[
				"people",
				() =>
					emitTracker({ type: "tracker.updated", payload: { key: "CA-11" } }),
			],
			["deletion", () => emitCard({ type: "card.deleted", cardId: 11 })],
			[
				"creation",
				() => emitCard({ type: "card.created", payload: { parentId: 10 } }),
			],
		];
		for (const [index, [, emit]] of events.entries()) {
			apiMock.getItemEstimate.mockResolvedValue(estimate(index + 1));
			act(emit);
			await screen.findByText(`${index + 1}m`);
		}
		expect(apiMock.getItemEstimate).toHaveBeenCalledTimes(1 + events.length);
		act(() => emitCard({ type: "card.updated", cardId: 99 }));
		await act(async () => {});
		expect(apiMock.getItemEstimate).toHaveBeenCalledTimes(1 + events.length);
	});

	it("follows them when their list could not be loaded", async () => {
		show(task);
		await screen.findByText("30m");
		await screen.findByText("Copy");
		apiMock.listSubtasks.mockRejectedValueOnce(new TypeError("offline"));
		apiMock.getItemEstimate.mockResolvedValue(estimate(5));
		act(() => emitCard({ type: "card.updated", cardId: 11 }));
		await screen.findByText("5m");
	});

	it("lists no Subtasks on a Subtask's own page", async () => {
		show({ ...task, parent: { id: 2, key: "CA-2", title: "Dark mode" } });
		await screen.findByText("30m");
		await waitFor(() => expect(apiMock.listSubtasks).not.toHaveBeenCalled());
	});

	it("shows each Subtask's estimate, and reads them again with the setting or project", async () => {
		const row = () => screen.getByRole("link").textContent;
		apiMock.listSubtasks.mockResolvedValue([{ ...canceled, estimate: null }]);
		const off = [makeProject({ id: 3 }), projects[0], makeProject({ id: 4 })];
		const { rerender } = render(view(task, [off[0]]));
		await screen.findByText("Copy");
		expect(row()).not.toContain("stimated");

		apiMock.listSubtasks.mockResolvedValue([
			{ ...canceled, estimate: { minutes: 0, missing: 0 } },
		]);
		rerender(view(task));
		await waitFor(() => expect(row()).toContain("0m"));

		rerender(view({ ...task, projectId: 4 }, [projects[0], off[2]]));
		await waitFor(() => expect(row()).not.toContain("0m"));
		apiMock.listSubtasks.mockResolvedValue([
			{ ...canceled, estimate: { minutes: 45, missing: 0 } },
		]);
		rerender(view(task));
		await waitFor(() => expect(row()).toContain("45m"));
	});

	it("reads them again when someone left the workspace", async () => {
		show(task);
		await screen.findByText("Copy");
		apiMock.listSubtasks.mockResolvedValue([]);
		act(() => emitTracker({ type: "membership.removed" }));
		await waitFor(() => expect(screen.queryByText("Copy")).toBeNull());
	});
});
