import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { formatDueRange } from "../../shared/boardViewUtils";
import {
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { rollup } from "../../shared/trackerRollup";
import { ProjectOverview } from "./ProjectOverview";
import type { TrackerItemAssignee, TrackerProject } from "./trackerTypes";

const status = (
	id: number,
	category: "backlog" | "started" | "completed" | "canceled",
) => ({
	id,
	kind: "status" as const,
	name: category,
	position: id,
	colour: "oklch(0.7 0.1 200)",
	category,
});

const person = (id: number, displayName: string): TrackerItemAssignee => ({
	id,
	username: `user-${id}`,
	displayName,
});

const project = (overrides: Partial<TrackerProject> = {}) =>
	makeProject({ id: 1, startDate: null, endDate: null, ...overrides });

const item = (
	id: number,
	category: "backlog" | "started" | "completed" | "canceled",
	assignees: TrackerItemAssignee[] = [],
) => makeWorkItem({ id, status: status(id, category), assignees });

function show(
	overrides: Partial<TrackerProject> = {},
	items = [item(1, "started")],
) {
	return render(<ProjectOverview project={project(overrides)} items={items} />);
}

afterEach(cleanup);

describe("ProjectOverview", () => {
	it("omits dates when both are null", () => {
		show();
		expect(screen.queryByRole("region", { name: "Dates" })).toBeNull();
	});

	it("shows a start date without an empty end", () => {
		show({ startDate: "2026-06-21" });
		const dates = screen.getByRole("region", { name: "Dates" });
		expect(dates.textContent).toBe(formatDueRange("2026-06-21", null));
		expect(dates.textContent).not.toContain("–");
	});

	it("shows an end date without an empty start", () => {
		show({ endDate: "2026-12-08" });
		const dates = screen.getByRole("region", { name: "Dates" });
		expect(dates.textContent).toBe(formatDueRange(null, "2026-12-08"));
		expect(dates.textContent).not.toContain("–");
	});

	it("shows both dates", () => {
		show({ startDate: "2026-12-08", endDate: "2026-12-10" });
		expect(screen.getByRole("region", { name: "Dates" }).textContent).toBe(
			formatDueRange("2026-12-08", "2026-12-10"),
		);
	});

	it("lists project managers by display name", () => {
		show({
			managers: [
				{ userId: 1, username: "ada", displayName: "Ada" },
				{ userId: 2, username: "budi", displayName: "Budi" },
			],
		});
		const managers = within(
			screen.getByRole("region", { name: "Project managers" }),
		);
		expect(
			managers.getAllByRole("listitem").map((row) => row.textContent),
		).toEqual(["Ada", "Budi"]);
	});

	it("says when the project has no manager", () => {
		show();
		expect(screen.getByText("No project manager yet.")).toBeTruthy();
		cleanup();
		show({ managers: [] });
		expect(screen.getByText("No project manager yet.")).toBeTruthy();
	});

	it("lists each assignee once, even when two share a display name", () => {
		show({}, [
			item(1, "started", [person(1, "Ada"), person(2, "Ada")]),
			item(2, "started", [person(1, "Ada"), person(3, "Budi")]),
		]);
		const assignees = within(screen.getByRole("region", { name: "Assignees" }));
		expect(
			assignees.getAllByRole("listitem").map((row) => row.textContent),
		).toEqual(["Ada", "Ada", "Budi"]);
	});

	it("says when nobody is assigned", () => {
		show({}, [item(1, "started", [])]);
		expect(screen.getByText("No one is assigned yet.")).toBeTruthy();
	});

	it("shows a description and keeps its line breaks", () => {
		show({ description: "Ship it\nsoon" });
		const text = screen.getByText(/Ship it/);
		expect(text.textContent).toBe("Ship it\nsoon");
		expect(text.className).toContain("whitespace-pre-wrap");
	});

	it("says when the description is empty or absent", () => {
		show({ description: "" });
		expect(screen.getByText("No description yet.")).toBeTruthy();
		cleanup();
		show();
		expect(screen.getByText("No description yet.")).toBeTruthy();
	});

	it("shows the no-tasks result", () => {
		show({}, []);
		expect(screen.getByText("No tasks")).toBeTruthy();
		expect(screen.queryByRole("progressbar")).toBeNull();
	});

	it("shows the no-active-work result", () => {
		show({}, [item(1, "canceled")]);
		expect(screen.getByText("No active work")).toBeTruthy();
	});

	it("draws rollup progress and does not count a second way", () => {
		const items = [item(1, "completed"), item(2, "started")];
		show({}, items);
		const result = rollup(items);
		if (result.kind !== "percent") throw new Error("expected a percent");
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
			String(Math.round(result.ratio * 100)),
		);
	});
});
