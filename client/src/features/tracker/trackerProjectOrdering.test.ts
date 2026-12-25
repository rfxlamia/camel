import { afterEach, describe, expect, it, vi } from "vitest";
import {
	groupByPhase,
	optimisticReorderPosition,
	POSITION_GAP,
	readCollapsedPhases,
	reorderNeighborBody,
	sortByPosition,
	writeCollapsedPhases,
} from "./trackerProjectOrdering";
import type { WorkItem } from "./trackerTypes";

const item = (id: number, position: number | null): WorkItem =>
	({ id, key: `t-${id}`, position }) as unknown as WorkItem;

describe("sortByPosition", () => {
	it("orders by position, then id, with missing positions last", () => {
		const sorted = sortByPosition([
			item(3, null),
			item(2, 10),
			item(1, 10),
			item(4, 5),
		]);
		expect(sorted.map((i) => i.id)).toEqual([4, 1, 2, 3]);
	});
});

describe("groupByPhase", () => {
	it("keeps the phases in list order and sorts inside each", () => {
		const at = (id: number, phaseId: number | null, position: number) => ({
			...item(id, position),
			phaseId,
		});
		const groups = groupByPhase([at(1, 9, 5), at(2, null, 9), at(3, null, 1)]);
		expect(
			[...groups].map(([id, list]) => [id, list.map((i) => i.id)]),
		).toEqual([
			[9, [1]],
			[null, [3, 2]],
		]);
	});
});

describe("reorderNeighborBody", () => {
	const list = [item(1, 1), item(2, 2), item(3, 3)];
	it("anchors the first slot to the item after it", () => {
		expect(reorderNeighborBody(list, 0)).toEqual({ afterKey: "t-2" });
	});
	it("anchors any other slot to the item before it", () => {
		expect(reorderNeighborBody(list, 2)).toEqual({ beforeKey: "t-2" });
	});
});

describe("optimisticReorderPosition", () => {
	it("uses the midpoint between neighbors", () => {
		const list = [item(1, 100), item(2, 0), item(3, 300)];
		expect(optimisticReorderPosition(list, 1)).toBe(200);
	});
	it("steps one gap past a single neighbor", () => {
		expect(optimisticReorderPosition([item(1, 0), item(2, 500)], 0)).toBe(
			500 - POSITION_GAP,
		);
		expect(optimisticReorderPosition([item(1, 500), item(2, 0)], 1)).toBe(
			500 + POSITION_GAP,
		);
	});
	it("falls back to the base gap without positioned neighbors", () => {
		expect(optimisticReorderPosition([item(1, null)], 0)).toBe(POSITION_GAP);
	});
});

describe("collapsed phase storage", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		sessionStorage.clear();
	});

	it("round-trips collapsed keys per project", () => {
		writeCollapsedPhases(7, new Set(["1", "no-phase"]));
		expect(readCollapsedPhases(7)).toEqual(new Set(["1", "no-phase"]));
		expect(readCollapsedPhases(8)).toEqual(new Set());
	});

	it("ignores malformed or non-string stored values", () => {
		sessionStorage.setItem("tracker:phase-collapse:7", "{not json");
		expect(readCollapsedPhases(7)).toEqual(new Set());
		sessionStorage.setItem("tracker:phase-collapse:7", '{"a":1}');
		expect(readCollapsedPhases(7)).toEqual(new Set());
		sessionStorage.setItem("tracker:phase-collapse:7", '["1",2]');
		expect(readCollapsedPhases(7)).toEqual(new Set(["1"]));
	});

	it("swallows storage write failures", () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("quota");
		});
		expect(() => writeCollapsedPhases(7, new Set(["1"]))).not.toThrow();
	});
});
