import { describe, expect, it } from "vitest";
import { visibleProjectRows } from "./sidebarProjectRows";

const rows = (count: number) =>
	Array.from({ length: count }, (_, i) => ({ project: { id: i + 1 } }));
const ids = (list: { project: { id: number } }[]) =>
	list.map((row) => row.project.id);

describe("visibleProjectRows", () => {
	it("returns nothing for no rows", () => {
		expect(visibleProjectRows([], 3, 8)).toEqual([]);
	});

	it("passes through up to the limit", () => {
		expect(ids(visibleProjectRows(rows(8), null, 8))).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8,
		]);
	});

	it("cuts to the limit", () => {
		expect(ids(visibleProjectRows(rows(10), null, 8))).toHaveLength(8);
	});

	it("appends the active project once when it is past the limit", () => {
		expect(ids(visibleProjectRows(rows(10), 10, 8))).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 10,
		]);
	});

	it("does not duplicate an active project inside the limit", () => {
		expect(ids(visibleProjectRows(rows(10), 3, 8))).toHaveLength(8);
	});

	it("ignores an active id that no longer exists", () => {
		expect(ids(visibleProjectRows(rows(10), 99, 8))).toHaveLength(8);
	});
});
