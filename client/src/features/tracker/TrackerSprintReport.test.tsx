import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { TrackerSprintReport } from "./TrackerSprintReport";
import type { SprintReport } from "./trackerSprintApi";

const report = (
	days: Partial<SprintReport["days"]> = {},
	progress: SprintReport["progress"] = {
		eligible: 3,
		completed: 2,
		percent: 66,
	},
	commitment: Partial<SprintReport["commitment"]> = {},
	effort: SprintReport["effort"] = null,
): SprintReport => ({
	days: { total: 10, elapsed: 5, remaining: 5, overdueBy: 0, ...days },
	progress,
	commitment: {
		committed: 3,
		completed: 2,
		canceled: 0,
		removed: 0,
		added: 0,
		...commitment,
	},
	effort,
	capacity: null,
	health: {
		state: "on_track",
		timePercent: 50,
		gap: -16,
		openTasks: 1,
		overloaded: [],
	},
});

const view = (signal: unknown = 1) => (
	<TrackerSprintReport workspaceId={7} sprintId={61} signals={[signal]} />
);
const open = async () => {
	const rendered = render(view());
	await act(async () => {});
	return rendered;
};

beforeEach(() => resetApiMock());
afterEach(cleanup);

describe("the report of a running sprint", () => {
	it("shows the days left and the server's percentage", async () => {
		apiMock.getSprintProgress.mockResolvedValue(report());
		await open();
		expect(apiMock.getSprintProgress).toHaveBeenCalledWith(7, 61);
		expect(screen.getByText("5 days left")).toBeTruthy();
		expect(screen.getByText("On track")).toBeTruthy();
		expect(screen.getByText("2 of 3 tasks done")).toBeTruthy();
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
			"66",
		);
	});

	it("compares the scope with the commitment", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report({}, undefined, {
				committed: 5,
				completed: 0,
				canceled: 1,
				removed: 2,
				added: 1,
			}),
		);
		await open();
		expect(
			screen.getByText(
				"Committed at start: 5 tasks · 0 done · 1 canceled · 2 removed · 1 added since",
			),
		).toBeTruthy();
	});

	it("still says what was added when nothing was committed", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report(
				{},
				{ eligible: 0, completed: 0, percent: null },
				{ committed: 0, completed: 0, added: 2 },
			),
		);
		await open();
		expect(
			screen.getByText("Committed at start: 0 tasks · 2 added since"),
		).toBeTruthy();
	});

	it("shows estimated effort apart from the task count", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report(
				{},
				undefined,
				{},
				{
					doneMinutes: 120,
					totalMinutes: 300,
					missing: 1,
					percent: 40,
				},
			),
		);
		await open();
		expect(
			screen.getByText("Estimated effort done: 2h of 5h (40%)"),
		).toBeTruthy();
		expect(screen.getByText("1 task not fully estimated")).toBeTruthy();
	});

	it("has no effort percentage for a total of zero", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report(
				{},
				undefined,
				{},
				{
					doneMinutes: 0,
					totalMinutes: 0,
					missing: 0,
					percent: null,
				},
			),
		);
		await open();
		expect(screen.getByText("Estimated effort done: 0m of 0m")).toBeTruthy();
		expect(screen.queryByText(/not fully estimated/)).toBeNull();
	});

	it("says when nothing is estimated, and nothing with estimates off", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report(
				{},
				undefined,
				{},
				{
					doneMinutes: 0,
					totalMinutes: null,
					missing: 3,
					percent: null,
				},
			),
		);
		await open();
		expect(screen.getByText("Nothing estimated yet")).toBeTruthy();
		expect(screen.getByText("3 tasks not fully estimated")).toBeTruthy();
		cleanup();
		apiMock.getSprintProgress.mockResolvedValue(report());
		await open();
		expect(screen.queryByText(/estimated/i)).toBeNull();
	});

	it("says by how much it is overdue", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report({ remaining: 0, overdueBy: 1 }),
		);
		await open();
		expect(screen.getByText("Overdue by 1 day")).toBeTruthy();
		expect(screen.queryByText(/left/)).toBeNull();
	});

	it("has no figure without eligible tasks", async () => {
		apiMock.getSprintProgress.mockResolvedValue(
			report({ remaining: 1 }, { eligible: 0, completed: 0, percent: null }),
		);
		await open();
		expect(screen.getByText("1 day left")).toBeTruthy();
		expect(screen.getByText("No tasks to measure yet.")).toBeTruthy();
		expect(screen.queryByRole("progressbar")).toBeNull();
	});

	it("can try again after a failed load", async () => {
		apiMock.getSprintProgress.mockRejectedValueOnce(new Error("down"));
		apiMock.getSprintProgress.mockResolvedValue(report());
		await open();
		await act(async () => {
			fireEvent.click(
				screen.getByRole("button", {
					name: "Try again to load the sprint progress",
				}),
			);
		});
		expect(screen.getByText("5 days left")).toBeTruthy();
	});

	it("loads again on a change and drops the older answer", async () => {
		let answerFirst: (r: SprintReport) => void = () => {};
		apiMock.getSprintProgress.mockReturnValueOnce(
			new Promise<SprintReport>((resolve) => {
				answerFirst = resolve;
			}),
		);
		apiMock.getSprintProgress.mockResolvedValue(report({ remaining: 3 }));
		const rendered = await open();
		await act(async () => rendered.rerender(view(2)));
		await act(async () => answerFirst(report({ remaining: 9 })));
		expect(screen.getByText("3 days left")).toBeTruthy();
		expect(apiMock.getSprintProgress).toHaveBeenCalledTimes(2);
	});
});
