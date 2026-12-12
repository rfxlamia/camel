// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BoardTimelinePanel from "./BoardTimelinePanel";
import type { Column } from "./boardTypes";

const columns: Column[] = [
	{
		id: 1,
		title: "To do",
		position: 1024,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [
			{
				id: 1,
				columnId: 1,
				title: "Plan sprint",
				description: "",
				position: 1,
				version: 1,
				createdAt: "",
				updatedAt: "",
				startedAt: null,
				doneAt: null,
				startDate: "2026-12-08",
				dueDate: "2026-12-11",
				assignees: [],
			},
			{
				id: 2,
				columnId: 1,
				title: "Someday task",
				description: "",
				position: 2,
				version: 1,
				createdAt: "",
				updatedAt: "",
				startedAt: null,
				doneAt: null,
				startDate: null,
				dueDate: null,
				assignees: [],
			},
		],
	},
];

function rangeLabel() {
	const nav = screen.getByRole("group", { name: "Calendar navigation" });
	return within(nav).getByText(/ to /).textContent;
}

describe("BoardTimelinePanel", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		// Local noon, so the date is the 9th in every time zone.
		vi.setSystemTime(new Date(2026, 11, 9, 12));
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("moves the window with zoom, Previous / Next and Today", () => {
		render(<BoardTimelinePanel columns={columns} onOpenCard={vi.fn()} />);
		expect(
			screen
				.getByRole("button", { name: "2 weeks" })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(rangeLabel()).toBe("Dec 7 to Dec 20");

		fireEvent.click(screen.getByRole("button", { name: "Next" }));
		expect(rangeLabel()).toBe("Dec 21 to Jan 3");
		fireEvent.click(screen.getByRole("button", { name: "Today" }));
		expect(rangeLabel()).toBe("Dec 7 to Dec 20");
		fireEvent.click(screen.getByRole("button", { name: "Previous" }));
		expect(rangeLabel()).toBe("Nov 23 to Dec 6");

		fireEvent.click(screen.getByRole("button", { name: "4 weeks" }));
		expect(rangeLabel()).toBe("Dec 7 to Jan 3");
	});

	it("highlights today in the header and draws the Today line", () => {
		render(<BoardTimelinePanel columns={columns} onOpenCard={vi.fn()} />);
		const days = screen.getAllByTestId("gantt-day");
		const today = days.find((day) => day.textContent === "Today9");
		expect(today?.className).toContain("bg-ink");
		expect(screen.getByTestId("timeline-today")).toBeTruthy();
	});

	it("has no milestone lane or Add milestone control", () => {
		const { container } = render(
			<BoardTimelinePanel columns={columns} onOpenCard={vi.fn()} />,
		);
		expect(screen.getByText("Timeline")).toBeTruthy();
		expect(screen.getByText("1 task")).toBeTruthy();
		expect(screen.queryByText("Roadmap")).toBeNull();
		expect(screen.queryByText("Milestones")).toBeNull();
		expect(screen.queryByRole("button", { name: /milestone/i })).toBeNull();
		expect(
			container.querySelector('[class*="--gantt-milestones-height"]'),
		).toBeNull();
	});

	it("lists undated cards below the timeline", () => {
		const onOpenCard = vi.fn();
		render(<BoardTimelinePanel columns={columns} onOpenCard={onOpenCard} />);
		const section = screen.getByRole("region", { name: "Unscheduled" });
		const gantt = screen.getByText("Timeline").closest(".gantt") as Element;
		expect(
			gantt.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(within(section).queryByText("Plan sprint")).toBeNull();
		fireEvent.click(
			within(section).getByRole("button", { name: "Someday task" }),
		);
		expect(onOpenCard).toHaveBeenCalledWith(columns[0].cards[1]);
	});
});
