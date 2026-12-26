// The Epic filter of Planning (#602): several values in the URL, and Recent.
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));

import { makeEpic } from "../../shared/trackerFixtures.test-support";
import { parseIdFilters } from "./projectFilter";
import { usePlanningFilter } from "./usePlanningFilter";

const epics = [40, 41, 42, 43, 44, 45].map((id) =>
	makeEpic({ id, state: id === 42 ? "done" : "planned" }),
);

function open(url: string, loaded = true) {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
	);
	return renderHook(
		(props: { epics: typeof epics; loaded: boolean }) => ({
			filter: usePlanningFilter(1, props),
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
		const shown = [40, 41, null].filter((epicId) => filter.shows({ epicId }));
		expect(shown).toEqual([40, null]);
		expect(filter.active).toBe(true);
	});

	it("ignores unknown Epics once the Epics are loaded", () => {
		const { filter } = open("/?epic=999").current;
		expect(filter.active).toBe(false);
		expect(filter.shows({ epicId: 40 })).toBe(true);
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

	it.each([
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
