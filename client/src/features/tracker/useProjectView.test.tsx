import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { type InitialEntry, MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "../../shared/trackerFixtures.test-support";
import { PROJECT_VIEW_STORAGE_KEY } from "./projectViewPrefs";
import type { TrackerProject } from "./trackerTypes";
import { useProjectPanel } from "./useProjectPanel";
import { useProjectView } from "./useProjectView";

const workspace = vi.hoisted(() => ({
	user: { id: 4 },
	activeWorkspaceId: 7,
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => workspace,
}));

const project = (id: number, defaultView?: string) =>
	makeProject({ id, name: `Project ${id}`, defaultView });

function open(entry: InitialEntry, initial?: TrackerProject) {
	return renderHook(
		({ shown }: { shown?: TrackerProject }) => {
			const [view, setView] = useProjectView(shown);
			const { panel } = useProjectPanel(shown?.id ?? 0, shown !== undefined);
			return { view, setView, panel, location: useLocation() };
		},
		{
			initialProps: { shown: initial },
			wrapper: ({ children }: { children: ReactNode }) => (
				<MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>
			),
		},
	);
}

const memory = () =>
	JSON.parse(localStorage.getItem(PROJECT_VIEW_STORAGE_KEY) ?? "{}");
const remember = (map: Record<string, string>) =>
	localStorage.setItem(PROJECT_VIEW_STORAGE_KEY, JSON.stringify(map));

beforeEach(() => {
	localStorage.clear();
	workspace.user = { id: 4 };
	workspace.activeWorkspaceId = 7;
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("useProjectView", () => {
	it.each([
		["the link", "?view=board", "planning", "list", "board"],
		["the memory", "", "planning", "list", "planning"],
		["the shared default", "", undefined, "list", "planning"],
		["legacy memory", "", "list", "board", "planning"],
		["Timeline", "", undefined, undefined, "timeline"],
		["a Reports link", "?view=reports", "list", "board", "reports"],
		["remembered Reports", "", "reports", "overview", "reports"],
		["the Reports default", "", undefined, "reports", "reports"],
		["an old link", "?view=list&group=epic", "reports", "reports", "planning"],
		["an overview link", "?view=overview", "list", "board", "overview"],
		["remembered overview", "", "overview", "list", "overview"],
		["the overview default", "", undefined, "overview", "overview"],
	])("takes %s first", async (_name, search, stored, shared, expected) => {
		if (stored) remember({ "4:7:1": stored });
		const { result } = open(`/projects/1${search}`, project(1, shared));
		expect(result.current.view).toBe(expected);
		await waitFor(() =>
			expect(result.current.location.search).toBe(`?view=${expected}`),
		);
		expect(memory()["4:7:1"]).toBe(expected);
	});

	it.each([
		["a link", "?view=sprint", "board", "list", "board"],
		["a memory", "", "calendar", "planning", "planning"],
		["a shared default", "", undefined, "calendar", "timeline"],
	])("skips %s that names no view", async (_n, search, stored, shared, to) => {
		if (stored) remember({ "4:7:1": stored });
		const { result } = open(`/projects/1${search}`, project(1, shared));
		await waitFor(() =>
			expect(result.current.location.search).toBe(`?view=${to}`),
		);
	});

	it.each([
		["not JSON", "{"],
		["null", "null"],
		["a string", '"board"'],
	])("falls through memory that is %s", (_name, raw) => {
		localStorage.setItem(PROJECT_VIEW_STORAGE_KEY, raw);
		const { result } = open("/projects/1", project(1, "list"));
		expect(result.current.view).toBe("planning");
	});

	it("still works when storage throws", async () => {
		const blocked = () => {
			throw new Error("blocked");
		};
		vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
		const { result } = open("/projects/1", project(1, "list"));
		await waitFor(() =>
			expect(result.current.location.search).toBe("?view=planning"),
		);
	});

	it.each([
		["another person", "5:7:1"],
		["another workspace", "4:8:1"],
		["another project", "4:7:2"],
	])("does not take the memory of %s", (_name, key) => {
		remember({ [key]: "board" });
		const { result } = open("/projects/1", project(1, "list"));
		expect(result.current.view).toBe("planning");
	});

	it.each([
		["board", "?view=board"],
		["planning", "?view=list"],
		["timeline", "?view=timeline"],
		["planning", "?view=planning"],
	])("keeps an explicit %s over an overview memory and default", async (view, search) => {
		remember({ "4:7:1": "overview" });
		const { result } = open(`/projects/1${search}`, project(1, "overview"));
		expect(result.current.view).toBe(view);
		await waitFor(() =>
			expect(result.current.location.search).toBe(`?view=${view}`),
		);
	});

	it("writes the chosen view and remembers it", async () => {
		const { result } = open("/projects/1?view=board&epic=3", project(1));
		act(() => result.current.setView("planning"));
		await waitFor(() =>
			expect(result.current.location.search).toBe("?view=planning&epic=3"),
		);
		expect(memory()).toEqual({ "4:7:1": "planning" });
	});

	it("remembers each project on its own", async () => {
		const { result, rerender } = open("/projects/1?view=board", project(1));
		rerender({ shown: project(2) });
		await waitFor(() => expect(memory()["4:7:2"]).toBe("board"));
		expect(result.current.view).toBe("board");
		expect(memory()["4:7:1"]).toBe("board");
	});

	it("waits for the project before naming or remembering a view", async () => {
		const { result, rerender } = open("/projects/1");
		expect(result.current.location.search).toBe("");
		expect(memory()).toEqual({});
		rerender({ shown: project(1, "board") });
		await waitFor(() =>
			expect(result.current.location.search).toBe("?view=board"),
		);
	});

	it("keeps the other params and the hash", async () => {
		const { result } = open("/projects/1?epic=3#phase-2", project(1, "list"));
		await waitFor(() =>
			expect(result.current.location.search).toBe("?epic=3&view=planning"),
		);
		expect(result.current.location.hash).toBe("#phase-2");
	});

	it("names the view although the tour request replaces the URL", async () => {
		const { result } = open(
			{ pathname: "/projects/1", state: { tour: true } },
			project(1, "timeline"),
		);
		await waitFor(() =>
			expect(result.current.location.search).toBe("?view=timeline"),
		);
		expect(result.current.panel).toBe("tour");
		expect(result.current.location.state).toBeNull();
	});
});
