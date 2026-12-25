import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("./TrackerBurndownChart", () => ({ default: () => null }));

import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { taskBurndown, timeBurndown } from "./sprintBurndown.test-support";
import { TrackerBurndown } from "./TrackerBurndown";

const view = (ended = false, signal: unknown = 1) => (
	<TrackerBurndown
		workspaceId={7}
		sprintId={61}
		sprintName="Sprint 4"
		ended={ended}
		signals={[signal]}
	/>
);
const open = async (ended = false) => {
	const rendered = render(view(ended));
	await act(async () => {
		fireEvent.click(
			screen.getByRole("button", { name: "Burndown of Sprint 4" }),
		);
	});
	return rendered;
};
/** The cells of each row, in order. */
const rows = () =>
	within(screen.getByRole("table", { hidden: true }))
		.getAllByRole("row", { hidden: true })
		.map((row) => [...row.children].map((cell) => cell.textContent));

beforeEach(() => resetApiMock());
afterEach(cleanup);

describe("the burndown of a sprint", () => {
	it("asks for nothing until it is opened", async () => {
		apiMock.getSprintBurndown.mockResolvedValue(taskBurndown);
		render(view());
		expect(apiMock.getSprintBurndown).not.toHaveBeenCalled();
		const button = screen.getByRole("button", {
			name: "Burndown of Sprint 4",
		});
		expect(button.getAttribute("aria-expanded")).toBe("false");
		await act(async () => {
			fireEvent.click(button);
		});
		expect(apiMock.getSprintBurndown).toHaveBeenCalledWith(7, 61);
		expect(button.getAttribute("aria-expanded")).toBe("true");
	});

	it("lists each day's work and changes of scope in Tasks", async () => {
		apiMock.getSprintBurndown.mockResolvedValue(taskBurndown);
		await open();
		expect(rows()).toEqual([
			[
				"Day",
				"Completed",
				"Added",
				"Reopened",
				"Removed",
				"Canceled",
				"Remaining",
			],
			["At start", "", "", "", "", "", "3"],
			["2 Mar", "1", "1", "1", "1", "0", "3"],
			["3 Mar", "1", "0", "0", "0", "1", "1"],
		]);
		expect(
			screen.getByText("3 tasks remaining at the start, 1 task today."),
		).toBeTruthy();
		expect(screen.queryByText(/No estimates were recorded/)).toBeNull();
		expect(screen.queryByText(/Ended early/)).toBeNull();
		expect(screen.queryByText(/UTC/)).toBeNull();
	});

	it("lists time with re-estimates and what is not estimated", async () => {
		apiMock.getSprintBurndown.mockResolvedValue(timeBurndown);
		await open();
		expect(rows()).toEqual([
			[
				"Day",
				"Completed",
				"Added",
				"Reopened",
				"Removed",
				"Canceled",
				"Re-estimated",
				"Remaining",
				"Not estimated",
			],
			["At start", "", "", "", "", "", "", "3h", "1"],
			["2 Mar", "1h", "0m", "0m", "0m", "0m", "-30m", "1h 30m", "2"],
		]);
		expect(
			screen.getByText(
				"3h remaining at the start (1 open task not fully estimated), 1h 30m today (2 open tasks not fully estimated).",
			),
		).toBeTruthy();
	});

	it("marks an early end and stops at the actual one", async () => {
		apiMock.getSprintBurndown.mockResolvedValue({
			...taskBurndown,
			endedEarly: true,
			zoneRecorded: false,
		});
		await open(true);
		expect(screen.getByText("Ended early, planned to end 10 Mar")).toBeTruthy();
		expect(screen.getByText(/shown in UTC/)).toBeTruthy();
		expect(
			screen.getByText("No estimates were recorded for this sprint."),
		).toBeTruthy();
		expect(
			screen.getByText("3 tasks remaining at the start, 1 task at the end."),
		).toBeTruthy();
		expect(rows().at(-1)?.[0]).toBe("3 Mar");
	});

	it("can be tried again after a failure", async () => {
		apiMock.getSprintBurndown.mockRejectedValueOnce(new Error("down"));
		await open();
		expect(screen.getByRole("alert").textContent).toContain(
			"Couldn't load the burndown.",
		);
		apiMock.getSprintBurndown.mockResolvedValue(taskBurndown);
		await act(async () => {
			fireEvent.click(
				screen.getByRole("button", {
					name: "Try again to load the burndown of Sprint 4",
				}),
			);
		});
		expect(screen.queryByRole("alert")).toBeNull();
		expect(rows()).toHaveLength(4);
	});

	it("loads again when a signal changes while it is open", async () => {
		apiMock.getSprintBurndown.mockResolvedValue(taskBurndown);
		const { rerender } = await open();
		await act(async () => rerender(view(false, 2)));
		expect(apiMock.getSprintBurndown).toHaveBeenCalledTimes(2);
	});
});
