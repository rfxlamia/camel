import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SprintStats } from "./SprintStats";
import type { SprintReport } from "./trackerSprintApi";

afterEach(cleanup);

const report = (changes: Partial<SprintReport> = {}): SprintReport => ({
	days: { total: 10, elapsed: 4, remaining: 6, overdueBy: 0 },
	progress: { eligible: 15, completed: 8, percent: 53 },
	commitment: {
		committed: 10,
		completed: 4,
		canceled: 2,
		removed: 1,
		added: 8,
	},
	effort: null,
	capacity: { from: "", to: "", workingDays: 0, members: [] },
	health: {
		state: "on_track",
		timePercent: 40,
		gap: -13,
		openTasks: 7,
		overloaded: [],
	},
	...changes,
});
const show = (r: SprintReport) =>
	render(
		<dl>
			<SprintStats name="Launch readiness" report={r} />
		</dl>,
	);

describe("SprintStats", () => {
	it("names the sprint and says how much is done in one line", () => {
		show(report());
		expect(screen.getByText("Launch readiness")).toBeTruthy();
		expect(screen.getByText("53%")).toBeTruthy();
		expect(screen.getByText(/8 of 15 tasks done/)).toBeTruthy();
		expect(screen.queryByText("6 days left")).toBeNull();
		expect(screen.getByText(/Sprint health: On track/)).toBeTruthy();
	});

	it("says in words whether done is ahead of, level with or behind the time", () => {
		const cases: [number, string][] = [
			[-13, "Done is 13 percentage points ahead of time elapsed."],
			[0, "Done matches time elapsed."],
			[1, "Done is 1 percentage point behind time elapsed."],
		];
		for (const [gap, sentence] of cases) {
			const { unmount } = show(report({ health: { ...report().health, gap } }));
			expect(screen.getByTitle(sentence)).toBeTruthy();
			unmount();
		}
	});

	it("shows a dash when no task can be measured", () => {
		show(report({ progress: { eligible: 0, completed: 0, percent: null } }));
		expect(screen.getByText("—")).toBeTruthy();
		expect(screen.getByText("No tasks to measure yet.")).toBeTruthy();
	});
});
