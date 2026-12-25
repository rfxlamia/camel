import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TrackerSprintHealth } from "./TrackerSprintHealth";
import type { SprintReport } from "./trackerSprintApi";

const show = (
	over: Partial<SprintReport["health"]>,
	donePercent: number | null = 20,
) =>
	render(
		<TrackerSprintHealth
			health={{
				state: "on_track",
				timePercent: 50,
				gap: 30,
				openTasks: 4,
				overloaded: [],
				...over,
			}}
			donePercent={donePercent}
		/>,
	).container.textContent;

afterEach(cleanup);

describe("a sprint's health", () => {
	it("names the state and what it rests on", () => {
		expect(show({ state: "off_track" })).toBe(
			"Sprint health:Off trackTime passed 50% · Tasks done 20% · 30 points behind · 4 open tasks",
		);
		cleanup();
		expect(show({ state: "at_risk", overloaded: ["Ana", "Budi"] })).toContain(
			"At risk",
		);
		cleanup();
		expect(show({ overloaded: ["Ana", "Budi"] })).toContain(
			"Overloaded: Ana, Budi",
		);
	});

	it("words a gap ahead of time, of one point and of none", () => {
		expect(show({ gap: -20, openTasks: 1 })).toContain(
			"20 points ahead · 1 open task",
		);
		cleanup();
		expect(show({ gap: 1 })).toContain("1 point behind");
		cleanup();
		expect(show({ gap: 0 })).toContain("On pace");
	});

	it("keeps the known evidence without eligible tasks", () => {
		expect(
			show(
				{
					state: "insufficient_data",
					gap: null,
					openTasks: 0,
					overloaded: ["Ana"],
				},
				null,
			),
		).toBe(
			"Sprint health:Insufficient dataTime passed 50% · No eligible tasks to judge by · Overloaded: Ana",
		);
	});
});
