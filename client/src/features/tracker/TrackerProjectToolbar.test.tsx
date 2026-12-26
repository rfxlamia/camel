import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	makeEpic,
	makeSprint,
} from "../../shared/trackerFixtures.test-support";
import { TrackerDefaultViewSetting } from "./TrackerDefaultViewSetting";
import { TrackerProjectToolbar } from "./TrackerProjectToolbar";
import type { ProjectEpicFilter } from "./useProjectEpicFilter";
import type { ProjectEpics } from "./useProjectEpics";
import type { ProjectSprintFilter } from "./useProjectSprintFilter";
import type { ProjectView } from "./useProjectView";

const epic = makeEpic({ id: 9, title: "Checkout" });
const sprint = makeSprint({ id: 3, name: "Sprint 1" });

function renderBar(view: ProjectView) {
	return render(
		<TrackerProjectToolbar
			view={view}
			onViewChange={vi.fn()}
			epics={
				{
					epics: [epic],
					loaded: true,
					failed: false,
					reload: vi.fn(),
					change: vi.fn(),
					remove: vi.fn(),
				} as ProjectEpics
			}
			epicFilter={
				{
					filter: epic.id,
					epic,
					newTaskEpicId: epic.id,
					setFilter: vi.fn(),
					grouping: "phase",
					setGrouping: vi.fn(),
					items: [],
					itemsByPhase: new Map(),
				} as ProjectEpicFilter
			}
			sprintFilter={
				{
					enabled: true,
					sprints: [sprint],
					filter: sprint.id,
					sprint: { id: sprint.id, name: sprint.name },
					setFilter: vi.fn(),
					clearAll: vi.fn(),
					items: [],
					itemsByPhase: new Map(),
				} as ProjectSprintFilter
			}
			hasTasks
			onAddTask={vi.fn()}
		/>,
	);
}

describe("TrackerProjectToolbar", () => {
	afterEach(cleanup);

	it.each([
		"overview",
		"reports",
	] as const)("hides the epic filter, the sprint filter, and Add task on %s", (view) => {
		renderBar(view);
		expect(
			screen.queryByRole("combobox", { name: "Filter by Epic" }),
		).toBeNull();
		expect(
			screen.queryByRole("combobox", { name: "Filter by sprint" }),
		).toBeNull();
		expect(screen.queryByRole("button", { name: "Add task" })).toBeNull();
	});

	it("shows those filters and Add task on List", () => {
		renderBar("list");
		expect(
			screen.getByRole("combobox", { name: "Filter by Epic" }),
		).toBeTruthy();
		expect(
			screen.getByRole("combobox", { name: "Filter by sprint" }),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "Add task" })).toBeTruthy();
	});

	it("keeps the filters on Board and still hides Add task", () => {
		renderBar("board");
		expect(
			screen.getByRole("combobox", { name: "Filter by Epic" }),
		).toBeTruthy();
		expect(
			screen.getByRole("combobox", { name: "Filter by sprint" }),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Add task" })).toBeNull();
	});
});

describe("TrackerDefaultViewSetting", () => {
	afterEach(cleanup);

	it("lists Overview and Reports after Planning", () => {
		render(
			<TrackerDefaultViewSetting
				value="list"
				readOnly={false}
				busy={false}
				onChange={vi.fn()}
			/>,
		);
		const select = screen.getByRole("combobox", { name: "Default view" });
		expect(
			[...select.querySelectorAll("option")].map(
				(option) => option.textContent,
			),
		).toEqual(["Board", "List", "Timeline", "Planning", "Overview", "Reports"]);
	});
});
