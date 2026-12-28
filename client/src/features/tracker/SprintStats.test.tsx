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
const show = (r: SprintReport, children?: React.ReactNode) =>
	render(
		<SprintStats name="Launch readiness" dates="Dec 24 – Jan 2" report={r}>
			{children}
		</SprintStats>,
	);
const stat = (label: string) => screen.getByText(label).closest("div");

describe("SprintStats", () => {
	it("names the sprint, its dates, its health and the days left", () => {
		show(report());
		expect(
			screen.getByRole("heading", { name: "Launch readiness" }),
		).toBeTruthy();
		expect(screen.getByText("Dec 24 – Jan 2")).toBeTruthy();
		expect(screen.getByText("On track").textContent).toBe(
			"Sprint health: On track",
		);
		expect(screen.getByText("6 days left")).toBeTruthy();
		expect(screen.queryByText("Current sprint")).toBeNull();
	});

	it("shows four stats, each with its figure and caption", () => {
		show(report());
		expect(stat("Time elapsed")?.textContent).toBe(
			"Time elapsed40%4 of 10 days",
		);
		expect(stat("Tasks done")?.textContent).toBe("Tasks done53%8 of 15 tasks");
		expect(stat("Remaining")?.textContent).toBe("Remaining7tasks");
		expect(stat("Scope")?.textContent).toBe(
			"Scope1510 at the start8 added, 1 removed, 2 canceled",
		);
	});

	it("leaves out the scope changes when there are none", () => {
		show(
			report({
				commitment: {
					committed: 15,
					completed: 8,
					canceled: 0,
					removed: 0,
					added: 0,
				},
			}),
		);
		expect(stat("Scope")?.textContent).toBe("Scope1515 at the start");
	});

	it("says whether done is ahead of, level with or behind the time", () => {
		const gap = (value: number | null) =>
			report({ health: { ...report().health, gap: value } });
		const { rerender } = render(
			<SprintStats name="S" report={gap(-13)}>
				{null}
			</SprintStats>,
		);
		expect(
			screen.getByText("Done is 13 percentage points ahead of time elapsed."),
		).toBeTruthy();
		rerender(
			<SprintStats name="S" report={gap(1)}>
				{null}
			</SprintStats>,
		);
		expect(
			screen.getByText("Done is 1 percentage point behind time elapsed."),
		).toBeTruthy();
		rerender(
			<SprintStats name="S" report={gap(0)}>
				{null}
			</SprintStats>,
		);
		expect(screen.getByText("Done matches time elapsed.")).toBeTruthy();
		rerender(
			<SprintStats name="S" report={gap(null)}>
				{null}
			</SprintStats>,
		);
		expect(screen.queryByText(/Done /)).toBeNull();
	});

	it("shows a late sprint as overdue and a warning state as at risk", () => {
		show(
			report({
				days: { total: 10, elapsed: 12, remaining: 0, overdueBy: 2 },
				health: { ...report().health, state: "at_risk" },
			}),
		);
		expect(screen.getByText("Overdue by 2 days")).toBeTruthy();
		expect(screen.getByText("At risk")).toBeTruthy();
	});

	it("says '1 day left' for a single day", () => {
		show(
			report({ days: { total: 10, elapsed: 9, remaining: 1, overdueBy: 0 } }),
		);
		expect(screen.getByText("1 day left")).toBeTruthy();
	});

	it("shows only the time when no task can be measured", () => {
		show(
			report({
				progress: { eligible: 0, completed: 0, percent: null },
				health: { ...report().health, state: "insufficient_data", gap: null },
			}),
		);
		expect(screen.getByText("Insufficient data")).toBeTruthy();
		expect(stat("Time elapsed")).toBeTruthy();
		expect(screen.getByText("No tasks to measure yet.")).toBeTruthy();
		expect(screen.queryByText("Tasks done")).toBeNull();
		expect(screen.queryByText("Remaining")).toBeNull();
		expect(screen.queryByText("Scope")).toBeNull();
	});

	it("lists who is overloaded", () => {
		show(
			report({ health: { ...report().health, overloaded: ["Kai", "Ana"] } }),
		);
		expect(screen.getByText("Overloaded: Kai, Ana")).toBeTruthy();
	});

	it("shows what it is given beneath the stats, such as the effort", () => {
		show(report(), <p>Estimated effort done: 1h of 2h (50%)</p>);
		expect(
			screen.getByText("Estimated effort done: 1h of 2h (50%)"),
		).toBeTruthy();
	});

	it("keeps the bars out of the accessibility tree", () => {
		show(report());
		expect(screen.queryAllByRole("progressbar")).toHaveLength(0);
	});
});
