import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TrackerSprintCapacity } from "./TrackerSprintCapacity";
import type { SprintReport } from "./trackerSprintApi";

type Member = NonNullable<SprintReport["capacity"]>["members"][number];

const member = (userId: number, over: Partial<Member>): Member => ({
	userId,
	displayName: `Member ${userId}`,
	capacityMinutes: 600,
	unavailable: false,
	plannedMinutes: 120,
	unscheduledMinutes: 0,
	overdueMinutes: 0,
	unestimated: 0,
	overloaded: false,
	...over,
});
const capacity = (members: Member[], workingDays = 10) => ({
	from: "2026-03-02",
	to: "2026-03-13",
	workingDays,
	members,
});
const show = (...members: Member[]) =>
	render(<TrackerSprintCapacity capacity={capacity(members)} />);
const rows = () =>
	screen.getAllByRole("listitem").map((row) => row.textContent ?? "");

afterEach(cleanup);

describe("a sprint's capacity", () => {
	it("tells overload, zero availability and no setup apart", () => {
		show(
			member(1, {
				plannedMinutes: 900,
				overloaded: true,
				unscheduledMinutes: 60,
				overdueMinutes: 30,
				unestimated: 2,
			}),
			member(2, { capacityMinutes: 0, unavailable: true, plannedMinutes: 0 }),
			member(3, { capacityMinutes: null, plannedMinutes: 0 }),
		);
		const [busy, away, unset] = rows();
		expect(busy).toContain("15 h planned of 10 h until the sprint ends");
		expect(busy).toContain("Overloaded");
		expect(busy).toContain("1 h unscheduled");
		expect(busy).toContain("0.5 h overdue");
		expect(busy).toContain("2 without estimate");
		expect(away).toContain("Unavailable until the sprint ends");
		expect(away).not.toContain("Capacity not set");
		expect(unset).toContain("Capacity not set");
		expect(unset).not.toContain("Unavailable");
		const list = screen.getByRole("list");
		expect(within(list).queryByRole("button")).toBeNull();
	});

	it("says so when only a weekend is left", () => {
		const note = /No working days are left before the sprint ends/;
		show(member(1, {}));
		expect(screen.queryByText(note)).toBeNull();
		cleanup();
		render(<TrackerSprintCapacity capacity={capacity([member(1, {})], 0)} />);
		expect(screen.getByText(note)).toBeTruthy();
	});

	it("shows nothing without people or for an overdue sprint", () => {
		expect(show().container.textContent).toBe("");
		cleanup();
		expect(
			render(<TrackerSprintCapacity capacity={null} />).container.textContent,
		).toBe("");
	});
});
