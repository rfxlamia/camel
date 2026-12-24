import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import type { PreparedPage } from "./myWorkDataLoader";
import { item } from "./myWorkTestSupport";
import type { MyWorkViewState } from "./myWorkUtils";
import { classifyLoadError, useMyWorkData } from "./useMyWorkData";

const { mockLoad, offeredCompletion } = vi.hoisted(() => ({
	mockLoad: vi.fn(),
	offeredCompletion: { listener: null as (() => void) | null },
}));

vi.mock("../../shared/workItemFollowUp", () => ({
	subscribeToOfferedCompletions: (listener: () => void) => {
		offeredCompletion.listener = listener;
		return () => {
			offeredCompletion.listener = null;
		};
	},
	followUpWrite: vi.fn(),
}));

vi.mock("../../api", () => ({ api: {} }));
vi.mock("./myWorkDataLoader", async (importOriginal) => ({
	...(await importOriginal<typeof import("./myWorkDataLoader")>()),
	loadMyWorkRequest: (...args: unknown[]) => mockLoad(...args),
}));

type Deferred = {
	resolve: (value: PreparedPage | null) => void;
	reject: (error: unknown) => void;
};

/** Queues one pending loader call and returns its controls. */
function nextLoad(): Deferred {
	const controls = {} as Deferred;
	mockLoad.mockImplementationOnce(
		() =>
			new Promise<PreparedPage | null>((resolve, reject) => {
				controls.resolve = resolve;
				controls.reject = reject;
			}),
	);
	return controls;
}

function view(overrides: Partial<MyWorkViewState> = {}): MyWorkViewState {
	return {
		scope: "active",
		workspaceId: "",
		source: "",
		q: "",
		page: 1,
		...overrides,
	};
}

function prepared(
	items: MyWorkItem[],
	{ active = false, page = 1 } = {},
): PreparedPage {
	return {
		loaded: {
			items,
			page,
			pageCount: 1,
			total: items.length,
			hasPrevious: false,
			hasNext: false,
		},
		workspaceOptions: [],
		workspaceItems: items,
		...(active ? { activeCandidates: items } : {}),
	};
}

function inWorkspace(id: number, name: string, title: string): MyWorkItem {
	return item(id, "started", {
		title,
		workspaceId: id,
		workspace: { id, name, timezone: "UTC" },
	});
}

function render(initial: MyWorkViewState) {
	return renderHook((props: MyWorkViewState) => useMyWorkData(props), {
		initialProps: initial,
	});
}

async function settle(load: Deferred, value: PreparedPage | null) {
	await act(async () => load.resolve(value));
}

let hidden = false;

beforeEach(() => {
	mockLoad.mockReset();
	hidden = false;
	Object.defineProperty(document, "hidden", {
		configurable: true,
		get: () => hidden,
	});
});

afterEach(() => {
	cleanup();
	delete (document as { hidden?: boolean }).hidden;
});

describe("classifyLoadError", () => {
	it("maps a 401 to a sign-in message", () => {
		expect(classifyLoadError({ status: 401 })).toEqual({
			kind: "auth",
			message: "Your session has expired. Sign in again to see your work.",
		});
	});

	it("keeps a transient error's message", () => {
		expect(classifyLoadError(new Error("boom"))).toEqual({
			kind: "transient",
			message: "boom",
		});
	});

	it.each([{}, { message: "" }, null])("falls back for %j", (error) => {
		expect(classifyLoadError(error)).toEqual({
			kind: "transient",
			message: "Couldn't load your work. Check your connection and try again.",
		});
	});
});

describe("useMyWorkData", () => {
	it("loads active candidates and sorts workspace options", async () => {
		const load = nextLoad();
		const items = [
			inWorkspace(3, "Zulu", "Zulu task"),
			inWorkspace(1, "Atlas", "Atlas task"),
			inWorkspace(2, "Beta", "Beta task"),
		];
		const { result } = render(view());

		expect(result.current.loading).toBe(true);
		expect(mockLoad).toHaveBeenCalledWith(
			expect.objectContaining({
				requestView: view(),
				requestViewKey: "active||",
				fresh: false,
			}),
		);
		await settle(load, prepared(items, { active: true }));

		expect(result.current.loading).toBe(false);
		expect(result.current.loadedScope).toBe("active");
		expect(result.current.activeItems).toBe(items);
		expect(result.current.loaded?.items.map((i) => i.id)).toEqual([3, 1, 2]);
		expect(result.current.workspaceOptions.map((w) => w.name)).toEqual([
			"Atlas",
			"Beta",
			"Zulu",
		]);
		expect(result.current.detailRefreshToken).toBe(0);
	});

	it("searches active candidates locally without refetching", async () => {
		const load = nextLoad();
		const items = [
			item(1, "started", { title: "Alpha report" }),
			item(2, "started", { title: "Zebra budget" }),
		];
		const { result, rerender } = render(view());
		await settle(load, prepared(items, { active: true }));

		rerender(view({ q: "zebra" }));

		expect(mockLoad).toHaveBeenCalledTimes(1);
		expect(result.current.loaded?.items.map((i) => i.id)).toEqual([2]);
		expect(result.current.loadedQuery).toBe("zebra");
	});

	it("pages active candidates client-side", async () => {
		const load = nextLoad();
		const items = Array.from({ length: 60 }, (_, i) => item(i + 1, "started"));
		const { result } = render(view());
		await settle(load, prepared(items, { active: true }));

		act(() => result.current.handlePageChange(2));

		expect(result.current.loaded?.page).toBe(2);
		expect(result.current.loaded?.items).toHaveLength(10);
		expect(mockLoad).toHaveBeenCalledTimes(1);
	});

	it("ignores client paging outside the active scope", async () => {
		const load = nextLoad();
		const { result } = render(view({ scope: "all" }));
		await settle(load, prepared([item(1, "done")]));

		act(() => result.current.handlePageChange(2));

		expect(result.current.loaded?.page).toBe(1);
	});

	it("keeps the previous list marked stale while another scope loads", async () => {
		const first = nextLoad();
		const activeItems = [item(1, "started")];
		const { result, rerender } = render(view());
		await settle(first, prepared(activeItems, { active: true }));

		const second = nextLoad();
		rerender(view({ scope: "all" }));

		expect(mockLoad).toHaveBeenLastCalledWith(
			expect.objectContaining({ requestView: view({ scope: "all" }) }),
		);
		expect(result.current.stale).toBe(true);
		expect(result.current.loaded?.items).toEqual(activeItems);

		const allItems = [item(9, "done")];
		await settle(second, prepared(allItems));

		expect(result.current.stale).toBe(false);
		expect(result.current.loaded?.items).toEqual(allItems);
		expect(result.current.loadedScope).toBe("all");
		expect(result.current.activeItems).toBeNull();
	});

	it("ignores a response that lands after a newer request", async () => {
		const older = nextLoad();
		const { result, rerender } = render(view({ scope: "all" }));
		const newer = nextLoad();
		rerender(view({ scope: "all", page: 2 }));

		await settle(older, prepared([item(1, "done")]));
		expect(result.current.loading).toBe(true);
		expect(result.current.loaded).toBeNull();

		await settle(newer, prepared([item(2, "done")], { page: 2 }));
		expect(result.current.loading).toBe(false);
		expect(result.current.loaded?.items.map((i) => i.id)).toEqual([2]);
	});

	it("reloads All only when its page changes", async () => {
		const load = nextLoad();
		const { rerender } = render(view({ scope: "all" }));
		await settle(load, prepared([item(1, "done")]));

		rerender(view({ scope: "all" }));
		expect(mockLoad).toHaveBeenCalledTimes(1);

		nextLoad();
		rerender(view({ scope: "all", page: 3 }));
		expect(mockLoad).toHaveBeenCalledTimes(2);
	});

	it("reports a failed first load", async () => {
		const load = nextLoad();
		const { result } = render(view());

		await act(async () => load.reject({ status: 401 }));

		expect(result.current.loading).toBe(false);
		expect(result.current.loaded).toBeNull();
		expect(result.current.loadError?.kind).toBe("auth");
		expect(result.current.activeItems).toBeNull();
	});

	it("hides loaded work when a refresh fails", async () => {
		const first = nextLoad();
		const { result } = render(view());
		await settle(first, prepared([item(1, "started")], { active: true }));

		const refresh = nextLoad();
		act(() => {
			void result.current.loadData({ fresh: true });
		});
		expect(result.current.loaded?.items).toHaveLength(1);
		await act(async () => refresh.reject(new Error("offline")));

		expect(result.current.loadError).toEqual({
			kind: "transient",
			message: "offline",
		});
		expect(result.current.loaded).toBeNull();
		expect(result.current.activeItems).toBeNull();
	});

	it("refreshes when the page becomes visible again", async () => {
		const first = nextLoad();
		const { result } = render(view());
		await settle(first, prepared([item(1, "started")], { active: true }));

		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});
		expect(mockLoad).toHaveBeenCalledTimes(1);

		hidden = true;
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});
		hidden = false;
		const refresh = nextLoad();
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});

		expect(mockLoad).toHaveBeenLastCalledWith(
			expect.objectContaining({ fresh: true }),
		);
		await settle(refresh, prepared([item(1, "started")], { active: true }));
		expect(result.current.detailRefreshToken).toBe(1);
	});

	it("does not bump the detail token when asked not to", async () => {
		const first = nextLoad();
		const { result } = render(view());
		await settle(first, prepared([item(1, "started")], { active: true }));

		const refresh = nextLoad();
		act(() => {
			void result.current.loadData({ fresh: true, refreshDetail: false });
		});
		await settle(refresh, prepared([item(1, "started")], { active: true }));

		expect(result.current.detailRefreshToken).toBe(0);
	});

	it("reloads after an offered Task was completed, which may be a row here", async () => {
		const first = nextLoad();
		const { unmount } = render(view());
		await settle(first, prepared([item(1, "started")], { active: true }));

		const refresh = nextLoad();
		act(() => offeredCompletion.listener?.());
		expect(mockLoad).toHaveBeenLastCalledWith(
			expect.objectContaining({ fresh: true }),
		);
		await settle(refresh, prepared([], { active: true }));
		unmount();
		expect(offeredCompletion.listener).toBeNull();
	});
});
