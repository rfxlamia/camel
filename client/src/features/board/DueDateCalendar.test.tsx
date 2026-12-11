// Run the whole file west of UTC so a UTC-parsed "YYYY-MM-DD" would land on
// the previous day; the calendar must parse dates as local days.
process.env.TZ = "America/Los_Angeles";

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DueDateCalendar } from "./DueDateCalendar";

function dayCells(container: HTMLElement) {
	return Array.from(
		container.querySelectorAll<HTMLButtonElement>("button[data-iso]"),
	);
}

describe("DueDateCalendar", () => {
	afterEach(() => cleanup());

	it("runs west of UTC", () => {
		expect(new Date(2026, 11, 13).getTimezoneOffset()).toBeGreaterThan(0);
	});

	it("shows the month of the value with that local day selected", () => {
		render(<DueDateCalendar value="2026-12-13" onPick={vi.fn()} />);
		expect(screen.getByText("December 2026")).toBeTruthy();
		const selected = screen.getByRole("button", {
			name: "Sunday, December 13, 2026",
		});
		expect(selected.getAttribute("aria-pressed")).toBe("true");
	});

	it("opens a first-of-month value on that month, not the previous one", () => {
		render(<DueDateCalendar value="2026-12-01" onPick={vi.fn()} />);
		expect(screen.getByText("December 2026")).toBeTruthy();
	});

	it("always renders 42 day cells with one tab stop", () => {
		const { container } = render(
			<DueDateCalendar value="2026-02-10" onPick={vi.fn()} />,
		);
		const cells = dayCells(container);
		expect(cells).toHaveLength(42);
		expect(cells.filter((cell) => cell.tabIndex === 0)).toHaveLength(1);
		expect(
			screen.getByRole("button", { name: "Tuesday, February 10, 2026" })
				.tabIndex,
		).toBe(0);
	});

	it("picks a clicked day as an ISO date", () => {
		const onPick = vi.fn();
		render(<DueDateCalendar value="2026-12-13" onPick={onPick} />);
		fireEvent.click(
			screen.getByRole("button", { name: "Friday, December 18, 2026" }),
		);
		expect(onPick).toHaveBeenCalledWith("2026-12-18");
	});

	it("pages between months", () => {
		render(<DueDateCalendar value="2026-12-13" onPick={vi.fn()} />);
		fireEvent.click(screen.getByRole("button", { name: "Next month" }));
		expect(screen.getByText("January 2027")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
		fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
		expect(screen.getByText("November 2026")).toBeTruthy();
	});

	it("moves by week with the arrow keys", () => {
		render(<DueDateCalendar value="2026-12-13" onPick={vi.fn()} />);
		const start = screen.getByRole("button", {
			name: "Sunday, December 13, 2026",
		});
		start.focus();
		fireEvent.keyDown(start, { key: "ArrowDown" });
		expect(document.activeElement?.getAttribute("aria-label")).toBe(
			"Sunday, December 20, 2026",
		);
	});

	it("crosses into the next month and keeps focus on the new day", async () => {
		render(<DueDateCalendar value="2026-12-31" onPick={vi.fn()} />);
		const last = screen.getByRole("button", {
			name: "Thursday, December 31, 2026",
		});
		last.focus();
		await act(async () => {
			fireEvent.keyDown(last, { key: "ArrowRight" });
		});
		expect(screen.getByText("January 2027")).toBeTruthy();
		expect(document.activeElement?.getAttribute("aria-label")).toBe(
			"Friday, January 1, 2027",
		);
		expect((document.activeElement as HTMLButtonElement).tabIndex).toBe(0);
	});

	it("starts on today's month when there is no value", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 5, 9, 12));
		render(<DueDateCalendar value={null} onPick={vi.fn()} />);
		expect(screen.getByText("June 2026")).toBeTruthy();
		const today = screen.getByRole("button", {
			name: "Tuesday, June 9, 2026",
		});
		expect(today.getAttribute("aria-current")).toBe("date");
		expect(today.tabIndex).toBe(0);
		vi.useRealTimers();
	});
});
