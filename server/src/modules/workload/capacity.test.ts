import { describe, expect, it } from "vitest";
import { capacityFor, weekOf, workingDays } from "./capacity.js";

/** Monday 7 to Sunday 13 December 2026. */
const WEEK = { from: "2026-12-07", to: "2026-12-13" };
const leave = (startDate: string, endDate: string, dailyMinutes = 0) => ({
	startDate,
	endDate,
	dailyMinutes,
});

describe("weeks and working days", () => {
	it("runs Monday to Sunday, also from a Sunday or across a year", () => {
		expect(weekOf("2026-12-13")).toEqual(WEEK);
		expect(weekOf("2026-12-07")).toEqual(WEEK);
		expect(weekOf("2027-01-01")).toEqual({
			from: "2026-12-28",
			to: "2027-01-03",
		});
	});

	it("works Monday to Friday", () => {
		expect(workingDays(WEEK)).toEqual([
			"2026-12-07",
			"2026-12-08",
			"2026-12-09",
			"2026-12-10",
			"2026-12-11",
		]);
		expect(workingDays({ from: "2026-12-12", to: "2026-12-13" })).toEqual([]);
	});
});

describe("capacityFor", () => {
	const capacity = (
		weekly: number | null,
		exceptions = [] as ReturnType<typeof leave>[],
		period = WEEK,
	) => capacityFor(weekly, exceptions, period);

	it("keeps not configured apart from 0", () => {
		expect(capacity(null)).toEqual({
			capacityMinutes: null,
			unavailable: false,
		});
		expect(capacity(0)).toEqual({ capacityMinutes: 0, unavailable: true });
		expect(capacity(2400)).toEqual({
			capacityMinutes: 2400,
			unavailable: false,
		});
	});

	it("lowers only the covered working days", () => {
		expect(capacity(2400, [leave("2026-12-10", "2026-12-20")])).toEqual({
			capacityMinutes: 1440,
			unavailable: false,
		});
		expect(capacity(2400, [leave("2026-12-12", "2026-12-13")])).toEqual({
			capacityMinutes: 2400,
			unavailable: false,
		});
	});

	it("takes the lowest of overlapping exceptions and never raises", () => {
		const exceptions = [
			leave("2026-12-07", "2026-12-07", 1000),
			leave("2026-12-08", "2026-12-08", 240),
			leave("2026-12-08", "2026-12-08", 120),
		];
		expect(capacity(2400, exceptions).capacityMinutes).toBe(2040);
	});

	it("is 0 when away all week, even without weekly hours", () => {
		const away = [leave("2026-12-01", "2026-12-31")];
		expect(capacity(null, away)).toEqual({
			capacityMinutes: 0,
			unavailable: true,
		});
		expect(capacity(2400, away)).toEqual({
			capacityMinutes: 0,
			unavailable: true,
		});
		const partly = [leave("2026-12-07", "2026-12-10")];
		expect(capacity(null, partly).capacityMinutes).toBeNull();
	});

	it("does not call a weekend unavailable", () => {
		const weekend = { from: "2026-12-12", to: "2026-12-13" };
		expect(capacity(null, [], weekend)).toEqual({
			capacityMinutes: null,
			unavailable: false,
		});
		expect(capacity(2400, [], weekend)).toEqual({
			capacityMinutes: 0,
			unavailable: false,
		});
	});

	it("never rounds a little capacity down to none", () => {
		const monday = { from: "2026-12-07", to: "2026-12-07" };
		expect(capacity(1, [], monday)).toEqual({
			capacityMinutes: 1,
			unavailable: false,
		});
	});
});

describe("capacityFor over a long period", () => {
	it("counts it without walking every day", () => {
		const period = { from: "1970-01-01", to: "2199-12-31" };
		const away = [leave("2026-12-07", "2026-12-11")];
		const started = performance.now();
		for (let i = 0; i < 200; i++) capacityFor(2400, away, period);
		expect(performance.now() - started).toBeLessThan(1000);
		expect(capacityFor(2400, away, period).capacityMinutes).toBe(
			capacityFor(2400, [], period).capacityMinutes! - 2400,
		);
	});
});
