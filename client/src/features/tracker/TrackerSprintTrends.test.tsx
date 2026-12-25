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
vi.mock("./TrackerTrendChart", () => ({ default: () => null }));

import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { trends } from "./sprintTrends.test-support";
import { TrackerSprintTrends } from "./TrackerSprintTrends";
import type { SprintTrends } from "./trackerSprintApi";

const view = (endedIds = "1,2,3,4", estimatesOn = true) => (
	<TrackerSprintTrends
		workspaceId={7}
		projectId={3}
		endedIds={endedIds}
		estimatesOn={estimatesOn}
	/>
);
const open = async (data: SprintTrends = trends, estimatesOn = true) => {
	apiMock.getSprintTrends.mockResolvedValue(data);
	const rendered = render(view("1,2,3,4", estimatesOn));
	await act(async () => {});
	return rendered;
};
const rows = () =>
	within(screen.getByRole("table"))
		.getAllByRole("row")
		.map((row) => [...row.children].map((cell) => cell.textContent));
const average = (over: Partial<SprintTrends["average"]>): SprintTrends => ({
	...trends,
	average: { ...trends.average, ...over },
});

beforeEach(() => resetApiMock());
afterEach(cleanup);

describe("the trends of ended sprints", () => {
	it("lists each sprint, marks early ones and shows the averages", async () => {
		await open();
		expect(apiMock.getSprintTrends).toHaveBeenCalledWith(7, 3);
		expect(rows()).toEqual([
			["Sprint", "Ended", "Tasks done", "Estimated time done"],
			["Sprint 1", "1 Mar", "4", "1h 30m, 1 not fully estimated"],
			["Sprint 2Ended early", "2 Mar", "1", "Not recorded"],
			["Sprint 3", "3 Mar", "2", "Unknown, 2 not fully estimated"],
			["Sprint 4", "4 Mar", "0", "0m"],
		]);
		expect(
			screen.getByText("Average over 3 sprints: 2 tasks done per sprint."),
		).toBeTruthy();
		expect(
			screen.getByText(
				"Estimated time over 3 sprints: 30m done per sprint, 3 tasks not fully estimated.",
			),
		).toBeTruthy();
		expect(screen.getByText(/left out of the averages/)).toBeTruthy();
	});

	it("shows Tasks alone while time estimates are off", async () => {
		await open({ ...trends, timeEstimatesOn: false }, false);
		expect(rows()[0]).toEqual(["Sprint", "Ended", "Tasks done"]);
		expect(screen.queryByText(/Estimated time/)).toBeNull();
	});

	it("says when there is nothing to average", async () => {
		await open(
			average({ sprints: 0, tasks: null, timeSprints: 0, minutes: null }),
		);
		expect(
			screen.getByText("No average yet: every ended sprint was ended early."),
		).toBeTruthy();
		expect(screen.queryByText(/Estimated time over/)).toBeNull();
	});

	it("says when there is no time to average, or none that is known", async () => {
		await open(average({ timeSprints: 0, minutes: null, missing: 0 }));
		expect(
			screen.getByText(
				"No time average: none of those sprints recorded estimates.",
			),
		).toBeTruthy();
		cleanup();
		await open(average({ timeSprints: 1, minutes: null, missing: 1 }));
		expect(
			screen.getByText(
				"Estimated time over 1 sprint: unknown, 1 task not fully estimated.",
			),
		).toBeTruthy();
	});

	it("loads again when a sprint ends and hides time once it is off", async () => {
		const { rerender } = await open();
		await act(async () => rerender(view("1,2,3,4,5")));
		expect(apiMock.getSprintTrends).toHaveBeenCalledTimes(2);
		await act(async () => rerender(view("1,2,3,4,5", false)));
		expect(rows()[0]).toEqual(["Sprint", "Ended", "Tasks done"]);
	});

	it("can be tried again after a failure", async () => {
		apiMock.getSprintTrends.mockRejectedValueOnce(new Error("down"));
		render(view());
		await act(async () => {});
		apiMock.getSprintTrends.mockResolvedValue(trends);
		await act(async () => {
			fireEvent.click(
				screen.getByRole("button", { name: "Try again to load the trends" }),
			);
		});
		expect(rows()).toHaveLength(5);
	});
});
