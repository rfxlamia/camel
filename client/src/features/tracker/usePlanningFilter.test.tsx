// The Epic filter of Planning (#602): several values in the URL, and Recent.
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));

import {
	makeEpic,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { parseIdFilters } from "./projectFilter";
import type { TrackerVocabulary } from "./trackerTypes";
import { usePlanningFilter } from "./usePlanningFilter";

const epics = [40, 41, 42, 43, 44, 45].map((id) =>
	makeEpic({ id, state: id === 42 ? "done" : "planned" }),
);

const statuses = [
	{ id: 1, name: "To do" },
	{ id: 2, name: "Done" },
] as TrackerVocabulary[];
const people = {
	people: [
		{ id: 5, name: "Maya" },
		{ id: 6, name: "Budi" },
	],
	loaded: true,
};
const task = (
	statusId: number,
	assignees: number[],
	epicId: number | null = 40,
) =>
	makeWorkItem({
		id: 1,
		epicId,
		status: statuses[statusId - 1],
		assignees: assignees.map((id) => ({
			id,
			username: `u${id}`,
			displayName: `User ${id}`,
		})),
	});

function open(url: string, loaded = true, known = { statuses, people }) {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
	);
	return renderHook(
		(props: { epics: typeof epics; loaded: boolean }) => ({
			filter: usePlanningFilter(1, props, known),
			params: new URLSearchParams(useLocation().search),
		}),
		{ wrapper, initialProps: { epics: loaded ? epics : [], loaded } },
	).result;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("parseIdFilters", () => {
	it.each([
		[null, []],
		["", []],
		["40", [40]],
		["40,none,x,40,-1,41", [40, "none", 41]],
	])("reads %s", (param, values) => {
		expect(parseIdFilters(param)).toEqual(values);
	});
});

describe("usePlanningFilter", () => {
	it("shows tasks of any chosen Epic, or of none", () => {
		const { filter } = open("/?epic=40,none").current;
		const shown = [40, 41, null].filter((epicId) =>
			filter.shows(task(1, [], epicId)),
		);
		expect(shown).toEqual([40, null]);
		expect(filter.active).toBe(true);
	});

	it("ignores unknown Epics once the Epics are loaded", () => {
		const { filter } = open("/?epic=999").current;
		expect(filter.active).toBe(false);
		expect(filter.shows(task(1, []))).toBe(true);
		expect(open("/?epic=999", false).current.filter.active).toBe(true);
	});

	it("adds, takes off and clears values and keeps the other parameters", () => {
		const result = open("/?view=planning&epic=40");
		act(() => result.current.filter.toggle(41));
		expect(result.current.params.get("epic")).toBe("40,41");
		act(() => result.current.filter.toggle(40));
		expect(result.current.params.get("epic")).toBe("41");
		act(() => result.current.filter.clear());
		expect(result.current.params.toString()).toBe("view=planning");
	});

	it("shows one Epic without the other filters", () => {
		const result = open("/?view=planning&epic=40,41&status=1&assignee=2");
		act(() => result.current.filter.showOnly(43));
		expect(result.current.params.toString()).toBe("view=planning&epic=43");
	});

	it.each<[string, boolean[]]>([
		["/?status=1", [true, true, false, true]],
		["/?status=1,2", [true, true, true, true]],
		["/?assignee=5", [true, false, true, false]],
		["/?assignee=none", [false, true, false, false]],
		["/?assignee=5,none", [true, true, true, false]],
		["/?status=1&assignee=5", [true, false, false, false]],
		["/?status=1&assignee=5&epic=41", [false, false, false, false]],
		["/?status=none,x,9&assignee=x,99", [true, true, true, true]],
	])("narrows by status and person with %s", (url, expected) => {
		const { filter } = open(url).current;
		const tasks = [task(1, [5]), task(1, []), task(2, [5, 6]), task(1, [6])];
		expect(tasks.map(filter.shows)).toEqual(expected);
		// Unknown values alone are no filter.
		expect(filter.active).toBe(!url.includes("x"));
	});

	it("trusts statuses and people until it knows some", () => {
		const { filter } = open("/?status=9&assignee=99", true, {
			statuses: [],
			people: { people: people.people, loaded: false },
		}).current;
		expect(filter.statuses).toEqual([9]);
		expect(filter.assignees).toEqual([99]);
		expect(filter.shows(task(1, [5]))).toBe(false);
	});

	it("changes statuses and people, and clears only what is asked", () => {
		const result = open("/?view=planning&epic=40");
		act(() => result.current.filter.toggleStatus(1));
		act(() => result.current.filter.toggleStatus(2));
		act(() => result.current.filter.toggleAssignee("none"));
		act(() => result.current.filter.toggleStatus(1));
		expect(Object.fromEntries(result.current.params)).toEqual({
			view: "planning",
			epic: "40",
			status: "2",
			assignee: "none",
		});
		act(() => result.current.filter.clear());
		expect(result.current.params.toString()).toBe(
			"view=planning&status=2&assignee=none",
		);
		act(() => result.current.filter.toggle(41));
		act(() => result.current.filter.clearDetails());
		expect(result.current.params.toString()).toBe("view=planning&epic=41");
		act(() => result.current.filter.toggleStatus(1));
		act(() => result.current.filter.clearAll());
		expect(result.current.params.toString()).toBe("view=planning");
	});

	it.each([
		["/?epic=40&status=1&assignee=5", 40],
		["/?epic=40", 40],
		["/?epic=42", undefined],
		["/?epic=none", undefined],
		["/?epic=40,none", undefined],
		["/?epic=40,41", undefined],
		["/", undefined],
	])("gives a new task from %s the Epic %s", (url, epicId) => {
		expect(open(url).current.filter.newTaskEpicId).toBe(epicId);
	});

	it("trusts the Epic for a new task until the Epics are here", () => {
		expect(open("/?epic=40", false).current.filter.newTaskEpicId).toBe(40);
	});

	it("remembers the last five Epics, newest first", () => {
		const result = open("/");
		for (const id of [40, 41, 42, 43, 44, 45]) {
			act(() => result.current.filter.remember(id));
		}
		act(() => result.current.filter.toggle(43));
		expect(result.current.filter.recent()).toEqual([43, 45, 44, 42, 41]);
	});

	it.each([
		"not json",
		"{}",
		'["40",null]',
	])("has no Recent when storage holds %s", (value) => {
		const getItem = vi.fn(() => value);
		vi.stubGlobal("localStorage", { getItem });
		expect(open("/").current.filter.recent()).toEqual([]);
		expect(getItem).toHaveBeenCalled();
	});

	it("goes on when storage fails", () => {
		const fail = () => {
			throw new Error("denied");
		};
		vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
		const result = open("/");
		act(() => result.current.filter.toggle(40));
		expect(result.current.params.get("epic")).toBe("40");
		expect(result.current.filter.recent()).toEqual([]);
	});
});
