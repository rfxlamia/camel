import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import { todayISODate } from "../../shared/boardViewUtils";
import {
	backlogStatus,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { ProjectAttention } from "./ProjectAttention";
import type { TrackerStatusCategory, WorkItem } from "./trackerTypes";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
afterEach(() => {
	cleanup();
	apiMock.listTrackerDependencies.mockReset();
});

const task = (
	id: number,
	date: string | null,
	category: TrackerStatusCategory = "backlog",
) =>
	makeWorkItem({
		id,
		title: "Task " + id,
		key: "CA-" + id,
		status: { ...backlogStatus, category },
		startDate: date,
		endDate: date,
	});
const element = (items: WorkItem[], id = 1) => (
	<MemoryRouter initialEntries={["/projects/1?view=overview"]}>
		<ProjectAttention
			key={id}
			workspaceId={7}
			project={makeProject({ id })}
			items={items}
		/>
	</MemoryRouter>
);
const pair = { predecessorId: 1, successorId: 2 };
it("stays hidden for today, undated and closed work", async () => {
	apiMock.listTrackerDependencies.mockResolvedValue({ dependencies: [pair] });
	render(
		element([
			task(1, todayISODate()),
			task(2, "2000-01-01", "completed"),
			task(3, "2000-01-01", "canceled"),
			task(4, null),
		]),
	);
	await waitFor(() =>
		expect(apiMock.listTrackerDependencies).toHaveBeenCalledWith(7, 1),
	);
	expect(screen.queryByText("Needs attention")).toBeNull();
});
it("opens overdue work oldest first over Overview", async () => {
	apiMock.listTrackerDependencies.mockResolvedValue({ dependencies: [] });
	render(
		element([
			task(1, "2001-10-12"),
			{ ...task(2, null), source: "board", dueDate: "2001-10-11" },
			task(3, todayISODate()),
		]),
	);
	const toggle = await screen.findByText("2 overdue tasks");
	expect(toggle.closest("details")?.open).toBe(false);
	fireEvent.click(toggle);
	const links = screen.getAllByRole("link");
	expect(links).toHaveLength(2);
	expect(links[0].getAttribute("href")).toBe(
		"/projects/1?view=overview&task=CA-2",
	);
	expect(links[0].textContent).toContain("Due Oct 11");
});
it("counts links separately even when the successor is shared", async () => {
	apiMock.listTrackerDependencies.mockResolvedValue({
		dependencies: [pair, { predecessorId: 3, successorId: 2 }],
	});
	render(
		element([
			task(1, "2099-02-01"),
			task(2, "2099-02-01"),
			task(3, "2099-02-03"),
		]),
	);
	fireEvent.click(await screen.findByText("2 scheduling conflicts"));
	expect(screen.getAllByRole("link", { name: /Task 2/ })).toHaveLength(2);
	expect(
		screen.getByText("Starts Feb 1, but CA-1 (Task 1) ends Feb 1."),
	).toBeTruthy();
	expect(
		screen.getByRole("link", { name: "Open in Timeline" }).getAttribute("href"),
	).toBe("/projects/1?view=timeline");
});
it("keeps late tasks but drops stale conflicts when reloading links fails", async () => {
	apiMock.listTrackerDependencies
		.mockResolvedValueOnce({ dependencies: [pair] })
		.mockRejectedValueOnce(new Error("offline"));
	const items = [task(1, "2099-02-01"), task(2, "2000-01-01")];
	const view = render(element(items));
	expect(await screen.findByText("1 scheduling conflict")).toBeTruthy();
	view.rerender(element(items));
	expect(
		await screen.findByText("Couldn't check scheduling conflicts."),
	).toBeTruthy();
	expect(screen.queryByText("1 scheduling conflict")).toBeNull();
	expect(screen.getByText("1 overdue task")).toBeTruthy();
});
it("clears conflicts on project switch", async () => {
	apiMock.listTrackerDependencies
		.mockResolvedValueOnce({ dependencies: [pair] })
		.mockResolvedValueOnce({ dependencies: [] });
	const items = [task(1, "2099-02-01"), task(2, "2099-02-01")];
	const view = render(element(items));
	expect(await screen.findByText("1 scheduling conflict")).toBeTruthy();
	view.rerender(element(items, 2));
	await waitFor(() =>
		expect(apiMock.listTrackerDependencies).toHaveBeenCalledWith(7, 2),
	);
	expect(screen.queryByText("Needs attention")).toBeNull();
});
