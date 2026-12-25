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
): SprintReport => ({
	days: { total: 10, elapsed: 5, remaining: 5, overdueBy: 0, ...days },
	progress,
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
		expect(screen.getByText("2 of 3 tasks done")).toBeTruthy();
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
			"66",
		);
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
