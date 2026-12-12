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
		render(
			<BoardTimelinePanel
				columns={columns}
				onOpenCard={vi.fn()}
				saveCard={vi.fn()}
			/>,
		);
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
		render(
			<BoardTimelinePanel
				columns={columns}
				onOpenCard={vi.fn()}
				saveCard={vi.fn()}
			/>,
		);
		const days = screen.getAllByTestId("gantt-day");
		const today = days.find((day) => day.textContent === "Today9");
		expect(today?.className).toContain("bg-ink");
		expect(screen.getByTestId("timeline-today")).toBeTruthy();
	});

	it("has no milestone lane or Add milestone control", () => {
		const { container } = render(
			<BoardTimelinePanel
				columns={columns}
				onOpenCard={vi.fn()}
				saveCard={vi.fn()}
			/>,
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
		render(
			<BoardTimelinePanel
				columns={columns}
				onOpenCard={onOpenCard}
				saveCard={vi.fn()}
			/>,
		);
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

	function drag(el: Element, dx: number) {
		fireEvent.mouseDown(el, { button: 0, clientX: 100, clientY: 10 });
		fireEvent.mouseMove(document, { clientX: 100 + dx / 2, clientY: 10 });
		fireEvent.mouseMove(document, { clientX: 100 + dx, clientY: 10 });
		fireEvent.mouseUp(document, { clientX: 100 + dx, clientY: 10 });
	}

	function renderWithSave(cards: Column["cards"], result = "saved") {
		const saveCard = vi.fn().mockResolvedValue(result);
		render(
			<BoardTimelinePanel
				columns={[{ ...columns[0], cards }]}
				onOpenCard={vi.fn()}
				saveCard={saveCard}
			/>,
		);
		return saveCard;
	}

	it("saves a moved bar's start and due dates with the card version", () => {
		const saveCard = renderWithSave([{ ...columns[0].cards[0], version: 4 }]);
		drag(screen.getByRole("button", { name: /^Plan sprint: / }), 96);
		expect(saveCard).toHaveBeenCalledWith(1, {
			startDate: "2026-12-10",
			dueDate: "2026-12-13",
			version: 4,
		});
	});

	it("adds a start date when a due-only bar is stretched back", () => {
		const dueOnly = {
			...columns[0].cards[0],
			startDate: null,
			dueDate: "2026-12-11",
			version: 2,
		};
		const saveCard = renderWithSave([dueOnly]);
		const bar = screen.getByRole("button", { name: /^Plan sprint: / });
		drag(
			within(bar.parentElement as HTMLElement).getByTestId(
				"gantt-bar-start-handle",
			),
			-96,
		);
		expect(saveCard).toHaveBeenCalledWith(1, {
			startDate: "2026-12-09",
			version: 2,
		});
	});

	it("leaves the bar where it was when the save fails", async () => {
		const saveCard = renderWithSave([columns[0].cards[0]], "error");
		const bar = screen.getByRole("button", { name: /^Plan sprint: / });
		const box = bar.parentElement as HTMLElement;
		const before = [box.style.left, box.style.width];
		drag(bar, 96);
		await Promise.resolve();
		expect(saveCard).toHaveBeenCalled();
		const after = screen.getByRole("button", { name: /^Plan sprint: / })
			.parentElement as HTMLElement;
		expect([after.style.left, after.style.width]).toEqual(before);
	});
});
