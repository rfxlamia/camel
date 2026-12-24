// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	divideEqually,
	formatEstimate,
	formatMinutes,
	readTime,
} from "./estimateTime";

describe("formatMinutes", () => {
	it.each([
		[0, "0m"],
		[45, "45m"],
		[120, "2h"],
		[150, "2h 30m"],
		[599_999, "9999h 59m"],
	])("shows %i as %s", (minutes, text) => {
		expect(formatMinutes(minutes)).toBe(text);
	});
});

describe("formatEstimate", () => {
	it.each([
		[null, 1, "Not estimated"],
		[0, 0, "0m"],
		[0, 1, "0m so far, 1 not estimated"],
		[150, 2, "2h 30m so far, 2 not estimated"],
	])("shows %s with %i missing as %s", (minutes, missing, text) => {
		expect(formatEstimate({ minutes, missing })).toBe(text);
	});
});

describe("readTime", () => {
	it.each([
		["2", "30", 150],
		["2", "", 120],
		["", "45", 45],
		["0", "0", 0],
		[" 1 ", "05", 65],
		["9999", "59", 599_999],
	])("reads %j h %j min", (hours, minutes, total) => {
		expect(readTime(hours, minutes)).toEqual({ minutes: total });
	});

	it.each([
		["", ""],
		["1", "60"],
		["10000", "0"],
		["1.5", ""],
		["-1", ""],
		["", "-5"],
		["", "2,5"],
		["1e2", ""],
	])("refuses %j h %j min", (hours, minutes) => {
		expect(readTime(hours, minutes)).toHaveProperty("error");
	});
});

describe("divideEqually", () => {
	it.each([
		[600, 3, [200, 200, 200]],
		[101, 3, [34, 34, 33]],
		[1, 2, [1, 0]],
		[0, 2, [0, 0]],
	])("divides %i by %i", (total, count, parts) => {
		expect(divideEqually(total, count)).toEqual(parts);
	});
});
