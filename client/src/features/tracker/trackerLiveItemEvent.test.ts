// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import {
	classifyLiveItemEvent,
	createLiveItemHandler,
	type LiveItemContext,
	MAX_LIVE_ITEM_FETCHES,
} from "./trackerLiveItemEvent";
import type { WorkItem } from "./trackerTypes";

const status = {
	id: 1,
	kind: "status" as const,
	name: "Todo",
	position: 1,
	colour: "x",
};

function item(overrides: Partial<WorkItem> & { key: string }): WorkItem {
	return makeWorkItem({ id: 1, status, source: "board", ...overrides });
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (err: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function harness(
	initial: WorkItem[],
	fetchItem: (key: string) => Promise<WorkItem>,
	pending: ReadonlySet<string> = new Set(),
) {
	let items = initial;
	const ctx: LiveItemContext = {
		itemsRef: {
			get current() {
				return items;
			},
			set current(next) {
				items = next;
			},
		},
		updateItems: (updater) => {
			items = updater(items);
		},
		deletedKeys: new Set<string>(),
		hasPending: (key) => pending.has(key),
		loadData: vi.fn(async () => true),
		fetchItem: vi.fn(fetchItem),
	};
	const handler = createLiveItemHandler(ctx);
	return { ctx, handler, items: () => items };
}

describe("classifyLiveItemEvent", () => {
	const items = [
		item({ key: "CA-1" }),
		item({ key: "CA-2", id: 42, source: "tracker" }),
	];
	const none = new Set<string>();

	it("patches card.updated, card.moved and card.reordered for a listed key", () => {
		for (const type of ["card.updated", "card.moved", "card.reordered"]) {
			expect(
				classifyLiveItemEvent({ type, payload: { key: "CA-1" } }, items, none),
			).toEqual({ kind: "patch", key: "CA-1" });
		}
	});

	it("resolves tracker.updated through the tracker row id", () => {
		expect(
			classifyLiveItemEvent(
				{ type: "tracker.updated", trackerItemId: 42 },
				items,
				none,
			),
		).toEqual({ kind: "patch", key: "CA-2" });
	});

	it("reloads tracker.updated when no tracker row matches", () => {
		expect(
			classifyLiveItemEvent(
				{ type: "tracker.updated", trackerItemId: 1 },
				items,
				none,
			),
		).toEqual({ kind: "reload" });
	});

	it("reloads an update without a key or for an unknown key", () => {
		expect(
			classifyLiveItemEvent({ type: "card.updated" }, items, none),
		).toEqual({ kind: "reload" });
		expect(
			classifyLiveItemEvent(
				{ type: "card.updated", payload: { key: "CA-9" } },
				items,
				none,
			),
		).toEqual({ kind: "reload" });
	});

	it("ignores a late update for a deleted key", () => {
		expect(
			classifyLiveItemEvent(
				{ type: "card.updated", payload: { key: "CA-9" } },
				items,
				new Set(["CA-9"]),
			),
		).toEqual({ kind: "ignore" });
	});

	it("keeps structural events as a full reload", () => {
		for (const type of [
			"card.created",
			"tracker.created",
			"tracker.project.updated",
			"tracker.phase.deleted",
		]) {
			expect(
				classifyLiveItemEvent({ type, payload: { key: "CA-1" } }, items, none),
			).toEqual({ kind: "reload" });
		}
	});

	it("reloads any patch event the server flags as rebalanced", () => {
		for (const event of [
			{ type: "card.reordered", payload: { key: "CA-1", rebalanced: true } },
			{ type: "card.moved", payload: { key: "CA-1", rebalanced: true } },
			{ type: "card.moved", payload: { rebalanced: true } },
			{
				type: "tracker.updated",
				trackerItemId: 42,
				payload: { rebalanced: true },
			},
		]) {
			expect(classifyLiveItemEvent(event, items, none)).toEqual({
				kind: "reload",
			});
		}
	});

	it("removes card.deleted by key and reloads one without a key", () => {
		expect(
			classifyLiveItemEvent(
				{ type: "card.deleted", payload: { key: "CA-1" } },
				items,
				none,
			),
		).toEqual({ kind: "remove", key: "CA-1" });
		expect(
			classifyLiveItemEvent({ type: "card.deleted" }, items, none),
		).toEqual({ kind: "reload" });
	});

	it("reloads a tracker.deleted that names no item", () => {
		expect(
			classifyLiveItemEvent({ type: "tracker.deleted" }, items, none),
		).toEqual({ kind: "reload" });
	});

	it("removes tracker.deleted by key or tracker id, else ignores it", () => {
		expect(
			classifyLiveItemEvent(
				{ type: "tracker.deleted", trackerItemId: 42 },
				items,
				none,
			),
		).toEqual({ kind: "remove", key: "CA-2" });
		expect(
			classifyLiveItemEvent(
				{ type: "tracker.deleted", trackerItemId: 7 },
				items,
				none,
			),
		).toEqual({ kind: "ignore" });
	});

	it("ignores unrelated events", () => {
		expect(
			classifyLiveItemEvent({ type: "comment.created" }, items, none),
		).toEqual({ kind: "ignore" });
	});
});

describe("createLiveItemHandler", () => {
	it("patches one row from a single-item fetch", async () => {
		const fresh = item({ key: "CA-1", title: "New", version: 2 });
		const h = harness(
			[item({ key: "CA-1" }), item({ key: "CA-2" })],
			async () => fresh,
		);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.ctx.fetchItem).toHaveBeenCalledWith("CA-1");
		expect(h.ctx.loadData).not.toHaveBeenCalled();
		expect(h.items()[0]).toBe(fresh);
		expect(h.items()).toHaveLength(2);
	});

	it("never steps a row back to an older version", async () => {
		const local = item({ key: "CA-1", title: "Local", version: 3 });
		const h = harness([local], async () => item({ key: "CA-1", version: 2 }));
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.items()[0]).toBe(local);
	});

	it("keeps an optimistic value at the same version while a write is pending", async () => {
		const optimistic = item({ key: "CA-1", title: "Optimistic", version: 1 });
		const h = harness(
			[optimistic],
			async () => item({ key: "CA-1", title: "Server", version: 1 }),
			new Set(["CA-1"]),
		);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.items()[0]).toBe(optimistic);
	});

	it("leaves the row's content unchanged on an echo of the actor's own write", async () => {
		const local = item({ key: "CA-1", title: "Mine", version: 2 });
		const h = harness([local], async () => ({ ...local }));
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.items()[0]).toEqual(local);
	});

	it("removes a deleted row without fetching and blocks later patches", async () => {
		const h = harness(
			[item({ key: "CA-1" }), item({ key: "CA-2" })],
			async () => item({ key: "CA-1", version: 5 }),
		);
		h.handler.handle({ type: "card.deleted", payload: { key: "CA-1" } });
		expect(h.items().map((it) => it.key)).toEqual(["CA-2"]);
		expect(h.ctx.deletedKeys.has("CA-1")).toBe(true);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.ctx.fetchItem).not.toHaveBeenCalled();
		expect(h.ctx.loadData).not.toHaveBeenCalled();
	});

	it("reloads after a delete of an unlisted key, e.g. a Subtask, and blocks it", () => {
		const h = harness([item({ key: "CA-1" })], vi.fn());
		h.handler.handle({ type: "card.deleted", payload: { key: "CA-9" } });
		expect(h.ctx.loadData).toHaveBeenCalledTimes(1);
		expect(h.ctx.deletedKeys.has("CA-9")).toBe(true);
	});

	it("drops a fetch that resolves after the row was deleted", async () => {
		const d = deferred<WorkItem>();
		const h = harness([item({ key: "CA-1" })], () => d.promise);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		h.handler.handle({ type: "card.deleted", payload: { key: "CA-1" } });
		d.resolve(item({ key: "CA-1", version: 9 }));
		await flush();
		expect(h.items()).toEqual([]);
	});

	it("clears a deleted key when the key is created again", () => {
		const h = harness([], async () => item({ key: "CA-1" }));
		h.ctx.deletedKeys.add("CA-1");
		h.handler.handle({ type: "card.created", payload: { key: "CA-1" } });
		expect(h.ctx.deletedKeys.has("CA-1")).toBe(false);
		expect(h.ctx.loadData).toHaveBeenCalledTimes(1);
	});

	it("falls back to a reload when the fetch fails (including 404)", async () => {
		const h = harness([item({ key: "CA-1" })], async () => {
			throw new Error("404");
		});
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.ctx.loadData).toHaveBeenCalledTimes(1);
		expect(h.items()).toHaveLength(1);
	});

	it("falls back to a reload on a prefix redirect", async () => {
		const h = harness([item({ key: "CA-1" })], async () =>
			item({ key: "CB-1", redirectFrom: "CA-1", canonicalKey: "CB-1" }),
		);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		await flush();
		expect(h.ctx.loadData).toHaveBeenCalledTimes(1);
		expect(h.items()[0]?.key).toBe("CA-1");
	});

	it("writes nothing and reloads nothing after dispose", async () => {
		const d = deferred<WorkItem>();
		const original = item({ key: "CA-1" });
		const h = harness([original], () => d.promise);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		h.handler.dispose();
		d.resolve(item({ key: "CA-1", version: 9 }));
		await flush();
		expect(h.items()[0]).toBe(original);
		h.handler.handle({ type: "card.updated" });
		expect(h.ctx.loadData).not.toHaveBeenCalled();
	});

	it("does not reload when a disposed fetch fails", async () => {
		const d = deferred<WorkItem>();
		const h = harness([item({ key: "CA-1" })], () => d.promise);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		h.handler.dispose();
		d.reject(new Error("boom"));
		await flush();
		expect(h.ctx.loadData).not.toHaveBeenCalled();
	});

	it("coalesces a burst for one key into at most two fetches", async () => {
		const first = deferred<WorkItem>();
		let calls = 0;
		const h = harness([item({ key: "CA-1" })], () => {
			calls += 1;
			return calls === 1
				? first.promise
				: Promise.resolve(item({ key: "CA-1", version: 4 }));
		});
		for (let i = 0; i < 5; i += 1) {
			h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		}
		first.resolve(item({ key: "CA-1", version: 3 }));
		await flush();
		await flush();
		expect(h.ctx.fetchItem).toHaveBeenCalledTimes(2);
		expect(h.items()[0]?.version).toBe(4);
	});

	it("re-snapshots pending state for the coalesced rerun", async () => {
		const first = deferred<WorkItem>();
		const pending = new Set(["CA-1"]);
		let calls = 0;
		const optimistic = item({ key: "CA-1", title: "Optimistic", version: 1 });
		const h = harness(
			[optimistic],
			() => {
				calls += 1;
				return calls === 1
					? first.promise
					: Promise.resolve(item({ key: "CA-1", title: "Server", version: 1 }));
			},
			pending,
		);
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		h.handler.handle({ type: "card.updated", payload: { key: "CA-1" } });
		pending.delete("CA-1");
		first.resolve(item({ key: "CA-1", title: "Server", version: 1 }));
		await flush();
		await flush();
		expect(h.items()[0]?.title).toBe("Server");
	});

	it("coalesces a burst of reloads into one plus one trailing reload", async () => {
		const first = deferred<boolean>();
		const h = harness([item({ key: "CA-1" })], async () =>
			item({ key: "CA-1" }),
		);
		vi.mocked(h.ctx.loadData).mockImplementationOnce(() => first.promise);
		for (let i = 0; i < 5; i += 1) h.handler.handle({ type: "card.updated" });
		expect(h.ctx.loadData).toHaveBeenCalledTimes(1);
		first.resolve(true);
		await flush();
		expect(h.ctx.loadData).toHaveBeenCalledTimes(2);
	});

	it("reloads once instead of fetching when too many keys are in flight", async () => {
		const keys = Array.from(
			{ length: MAX_LIVE_ITEM_FETCHES + 1 },
			(_, i) => `CA-${i + 1}`,
		);
		const never = new Promise<WorkItem>(() => undefined);
		const h = harness(
			keys.map((key) => item({ key })),
			() => never,
		);
		for (const key of keys) {
			h.handler.handle({ type: "card.updated", payload: { key } });
		}
		expect(h.ctx.fetchItem).toHaveBeenCalledTimes(MAX_LIVE_ITEM_FETCHES);
		expect(h.ctx.loadData).toHaveBeenCalledTimes(1);
	});
});
