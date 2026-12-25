import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CapacitySummary } from "./CapacitySummary";
import type { MemberCapacity } from "./workloadTypes";

function capacity(over: Partial<MemberCapacity> = {}): MemberCapacity {
	return {
		userId: 1,
		weeklyMinutes: 2400,
		exceptions: [],
		capacityMinutes: 2400,
		unavailable: false,
		plannedMinutes: 1080,
		unscheduledMinutes: 0,
		overdueMinutes: 0,
		unestimated: 0,
		overloaded: false,
		focus: null,
		...over,
	};
}

const text = (over: Partial<MemberCapacity>, week: "this" | "next" = "this") =>
	render(<CapacitySummary capacity={capacity(over)} when={`${week} week`} />)
		.container.textContent ?? "";

const unconfigured = { weeklyMinutes: null, capacityMinutes: null };

describe("CapacitySummary", () => {
	afterEach(cleanup);

	it("compares planned effort with capacity in the shown week", () => {
		expect(text({})).toBe("18 h planned of 40 h this week");
		expect(text({}, "next")).toBe("18 h planned of 40 h next week");
	});

	it("follows the report for overload", () => {
		expect(text({ plannedMinutes: 2400 })).not.toContain("Overloaded");
		expect(text({ plannedMinutes: 2460, overloaded: true })).toContain(
			"Overloaded",
		);
	});

	it("says unavailable, with planned effort only when there is some", () => {
		const away = { capacityMinutes: 0, unavailable: true };
		expect(text({ ...away, plannedMinutes: 0 }, "next")).toBe(
			"Unavailable next week",
		);
		const busy = text({
			...away,
			weeklyMinutes: null,
			plannedMinutes: 480,
			overloaded: true,
		});
		expect(busy).toContain("Unavailable this week");
		expect(busy).toContain("8 h planned of 0 h");
		expect(busy).toContain("Overloaded");
	});

	it("shows no capacity figure or overload while not configured", () => {
		expect(text({ ...unconfigured, plannedMinutes: 0 })).toBe("");
		expect(text(unconfigured)).toBe("18 h planned this week");
	});

	it("keeps unscheduled, overdue and unestimated work apart", () => {
		const shown = text({
			...unconfigured,
			plannedMinutes: 0,
			unscheduledMinutes: 360,
			overdueMinutes: 240,
			unestimated: 3,
		});
		expect(shown).toContain("6 h unscheduled");
		expect(shown).toContain("4 h overdue");
		expect(shown).toContain("3 without estimate");
		expect(shown).not.toContain("planned");
	});
});
