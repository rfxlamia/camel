import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import { useTrackerProjectItems } from "./useTrackerProjectItems";

const status = {
	id: 1,
	kind: "status" as const,
	name: "Todo",
	position: 1,
	colour: "x",
};

describe("useTrackerProjectItems", () => {
	it("counts a direct optimistic write as pending until every release", () => {
		const { result } = renderHook(() => useTrackerProjectItems());
		const releaseA = result.current.trackWrite("CA-1");
		const releaseB = result.current.trackWrite("CA-1");
		expect(result.current.hasPending("CA-1")).toBe(true);
		releaseA();
		expect(result.current.hasPending("CA-1")).toBe(true);
		releaseB();
		expect(result.current.hasPending("CA-1")).toBe(false);
	});

	it("keeps an optimistic value at the same version during a direct write", () => {
		const { result } = renderHook(() => useTrackerProjectItems());
		const server = makeWorkItem({
			id: 1,
			key: "CA-1",
			status,
			title: "Server",
		});
		act(() => result.current.beginItemsLoad()([server]));
		const optimistic = { ...server, title: "Optimistic" };
		act(() => result.current.updateItems(() => [optimistic]));
		const release = result.current.trackWrite("CA-1");
		act(() => result.current.beginItemsLoad()([server]));
		expect(result.current.items[0]?.title).toBe("Optimistic");
		release();
	});

	describe("reads of one version that end in another order (#410)", () => {
		const row = (minutes: number, title = "Task") =>
			makeWorkItem({
				id: 1,
				key: "CA-1",
				status,
				title,
				estimate: { minutes, missing: 0 },
			});
		const setup = () => {
			const { result } = renderHook(() => useTrackerProjectItems());
			act(() => result.current.beginItemsLoad()([row(1)]));
			return {
				hook: result.current,
				row: () => result.current.items[0],
				minutes: () => result.current.items[0]?.estimate?.minutes,
			};
		};

		it("keeps a later single read over an earlier list", () => {
			const { hook, minutes } = setup();
			const install = hook.beginItemsLoad();
			const single = hook.beginRead();
			expect(single(row(1), row(2))).toBe(true);
			act(() => hook.updateItems(() => [row(2)]));
			act(() => install([row(1)]));
			expect(minutes()).toBe(2);
		});

		it("refuses an earlier single read after a later list, but not a newer version", () => {
			const { hook, minutes } = setup();
			const single = hook.beginRead();
			act(() => hook.beginItemsLoad()([row(2)]));
			expect(minutes()).toBe(2);
			expect(single(row(2), row(1))).toBe(false);
			expect(single(row(2), { ...row(3), version: 2 })).toBe(true);
		});

		it("takes only the estimate under a pending write, and only from a later read", () => {
			const { hook, row: shown, minutes } = setup();
			const early = hook.beginItemsLoad;
			const release = hook.trackWrite("CA-1");
			act(() => hook.updateItems(() => [row(1, "Optimistic")]));
			const single = hook.beginRead();
			act(() => early()([row(2)]));
			expect(shown()).toMatchObject({ title: "Optimistic" });
			expect(minutes()).toBe(2);
			expect(single(row(2), row(1))).toBe(false);
			release();
		});
	});

	it("does not revive a key a live event deleted", () => {
		const { result } = renderHook(() => useTrackerProjectItems());
		const install = result.current.beginItemsLoad();
		result.current.deletedKeysRef.current.add("CA-1");
		act(() =>
			install([
				makeWorkItem({ id: 1, key: "CA-1", status }),
				makeWorkItem({ id: 2, key: "CA-2", status }),
			]),
		);
		expect(result.current.items.map((it) => it.key)).toEqual(["CA-2"]);
	});
});
