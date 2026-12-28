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
			path: "M0,0 H95 Q100,0 100,5 V95 Q100,100 105,100 H200",
		});
	});

	it("still bends when both edges are on one line", () => {
		expect(connectorShape(96, 96, false)).toEqual({
			left: 96,
			width: 1,
			path: "M0,0 H10 Q15,0 15,5 V45 Q15,50 10,50 H-10 Q-15,50 -15,55 V95 Q-15,100 -10,100 H0",
		});
	});

	it("loops back for an earlier successor", () => {
		expect(connectorShape(288, 96, false)).toEqual({
			left: 96,
			width: 192,
			path: "M192,0 H202 Q207,0 207,5 V45 Q207,50 202,50 H-10 Q-15,50 -15,55 V95 Q-15,100 -10,100 H0",
		});
	});

	it("routes clipped dependencies through the gap beside the source row", () => {
		expect(connectorShape(672, 0, false, 88, 44, 672)).toMatchObject({
			path: "M666,0 V17 Q666,22 661,22 H11 Q6,22 6,27 V88",
			verticalTip: 6,
		});
		expect(connectorShape(672, 0, true, 88, 44, 672).path).toBe(
			"M666,88 V71 Q666,66 661,66 H11 Q6,66 6,61 V0",
		);
	});

	it("runs upwards when the successor is in an earlier row", () => {
		expect(connectorShape(100, 300, true).path).toBe(
			"M0,100 H95 Q100,100 100,95 V5 Q100,0 105,0 H200",
		);
	});
});
