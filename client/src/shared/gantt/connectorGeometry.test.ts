// @vitest-environment node
import { describe, expect, it } from "vitest";
import { connectorColumns, connectorShape } from "./connectorGeometry";

const span = (start: string, end = start) => ({ start, end });
const cols = (from: [string, string?], to: [string, string?]) =>
	connectorColumns(span(...from), span(...to), "2026-12-07", 14);

describe("connectorColumns", () => {
	it("runs from the predecessor's end edge to the successor's start edge", () => {
		expect(
			cols(["2026-12-08", "2026-12-10"], ["2026-12-14", "2026-12-15"]),
		).toEqual({ from: 4, to: 7 });
	});

	it("meets on one edge for the next day and turns back for an overlap", () => {
		expect(cols(["2026-12-08"], ["2026-12-09"])).toEqual({ from: 2, to: 2 });
		expect(cols(["2026-12-08", "2026-12-12"], ["2026-12-09"])).toEqual({
			from: 6,
			to: 2,
		});
	});

	it("uses the visible edge of a bar cut by the window", () => {
		expect(cols(["2026-12-18", "2026-12-30"], ["2026-12-19"])).toEqual({
			from: 14,
			to: 12,
		});
		expect(cols(["2026-12-08"], ["2026-12-01", "2026-12-09"])).toEqual({
			from: 2,
			to: 0,
		});
	});

	it("is null when either bar is outside the window", () => {
		expect(cols(["2026-12-01"], ["2026-12-09"])).toBeNull();
		expect(cols(["2026-12-09"], ["2026-12-21"])).toBeNull();
	});
});

describe("connectorShape", () => {
	it("leaves to the right and arrives from the left", () => {
		expect(connectorShape(100, 300, false)).toEqual({
			left: 100,
			width: 200,
			path: "M0,0 C100,0 100,100 200,100",
		});
	});

	it("still bends when both edges are on one line", () => {
		expect(connectorShape(96, 96, false)).toEqual({
			left: 96,
			width: 1,
			path: "M0,0 C24,0 -24,100 0,100",
		});
	});

	it("loops back for an earlier successor", () => {
		expect(connectorShape(288, 96, false)).toEqual({
			left: 96,
			width: 192,
			path: "M192,0 C288,0 -96,100 0,100",
		});
	});

	it("runs upwards when the successor is in an earlier row", () => {
		expect(connectorShape(100, 300, true).path).toBe(
			"M0,100 C100,100 100,0 200,0",
		);
	});
});
