// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardTimelineView from "./BoardTimelineView";
import type { Card, Column } from "./boardTypes";

afterEach(cleanup);

function card(patch: Partial<Card> & { id: number }): Card {
	return {
		columnId: 1,
		title: `Card ${patch.id}`,
		description: "",
		position: patch.id,
		version: 1,
		createdAt: "",
		updatedAt: "",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		startDate: null,
		assignees: [],
		...patch,
	};
}

function column(patch: Partial<Column> & { id: number }): Column {
	return {
		title: `Column ${patch.id}`,
		position: patch.id * 1024,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
		...patch,
	};
}

const columns = [
	column({
		id: 2,
		title: "Done",
		cards: [
			card({
				id: 3,
				title: "Ship it",
				dueDate: "2026-12-10",
				doneAt: "2026-12-10T10:00:00Z",
			}),
		],
	}),
	column({
		id: 1,
		title: "To do",
		cards: [
			card({
				id: 1,
				title: "Plan sprint",
				startDate: "2026-12-08",
				dueDate: "2026-12-11",
				checklist: { done: 1, total: 4 },
				assignees: [{ id: 7, username: "ana", displayName: "Ana" }],
			}),
			card({ id: 2, title: "Due only", dueDate: "2026-12-15" }),
			card({ id: 4, title: "Later", dueDate: "2027-02-01" }),
			card({ id: 5, title: "Someday" }),
		],
	}),
];

function renderView(onOpenCard = vi.fn(), onReschedule?: () => void) {
	render(
		<BoardTimelineView
			columns={columns}
			windowStart="2026-12-07"
			days={14}
			today="2026-12-09"
			onOpenCard={onOpenCard}
			onReschedule={onReschedule}
		/>,
	);
	return onOpenCard;
}

function drag(el: Element, dx: number) {
	fireEvent.mouseDown(el, { button: 0, clientX: 100, clientY: 10 });
	fireEvent.mouseMove(document, { clientX: 100 + dx / 2, clientY: 10 });
	fireEvent.mouseMove(document, { clientX: 100 + dx, clientY: 10 });
	fireEvent.mouseUp(document, { clientX: 100 + dx, clientY: 10 });
}

function columnGroups(name: string) {
	const [sidebar, timeline] = screen.getAllByRole("group", { name });
	return { sidebar, timeline };
}

describe("BoardTimelineView", () => {
	it("groups dated cards per column in column order with counts", () => {
		renderView();
		const headers = screen.getAllByTestId("gantt-phase-header");
		expect(headers.map((h) => h.dataset.phase)).toEqual(["To do", "Done"]);
		expect(
			headers.map(
				(h) => within(h).getByTestId("gantt-phase-count").textContent,
			),
		).toEqual(["3", "1"]);
		expect(screen.queryByText("Someday")).toBeNull();
	});

	it("draws a bar from the start date to the due date", () => {
		renderView();
		const { timeline } = columnGroups("To do");
		const bar = within(timeline).getByRole("button", {
			name: /^Plan sprint: /,
		});
		expect(bar.getAttribute("aria-label")).toBe(
			"Plan sprint: Dec 8 to Dec 11, 25% done",
		);
		expect(bar.classList.contains("tracker-roadmap-bar")).toBe(true);
		const box = bar.parentElement as HTMLElement;
		expect(box.style.left).toBe("calc(var(--gantt-column-width) * 1)");
		expect(box.style.width).toBe("calc(var(--gantt-column-width) * 4)");
	});

	it("draws a one-day bar for a card with only a due date", () => {
		renderView();
		const bar = screen.getByRole("button", { name: /^Due only: / });
		expect(bar.getAttribute("aria-label")).toBe(
			"Due only: Dec 15 to Dec 15, 0% done",
		);
		expect((bar.parentElement as HTMLElement).style.width).toBe(
			"calc(var(--gantt-column-width) * 1)",
		);
	});

	it("shows done cards at 100%", () => {
		renderView();
		expect(
			screen.getByRole("button", {
				name: "Ship it: Dec 10 to Dec 10, 100% done",
			}),
		).toBeTruthy();
	});

	it("gives every sidebar row exactly one timeline row", () => {
		renderView();
		const { sidebar, timeline } = columnGroups("To do");
		expect(within(sidebar).getAllByRole("listitem")).toHaveLength(3);
		expect(timeline.querySelectorAll("[data-gantt-row]")).toHaveLength(3);
		expect(within(timeline).getByText("Outside this view")).toBeTruthy();
	});

	it("opens a card from its sidebar title and from its bar", () => {
		const onOpenCard = renderView();
		const { sidebar, timeline } = columnGroups("To do");
		fireEvent.click(
			within(sidebar).getByRole("button", { name: "Plan sprint" }),
		);
		expect(onOpenCard).toHaveBeenLastCalledWith(columns[1].cards[0]);
		fireEvent.click(
			within(timeline).getByRole("button", { name: /^Due only: / }),
		);
		expect(onOpenCard).toHaveBeenLastCalledWith(columns[1].cards[1]);
	});

	it("has no resize handles without a reschedule handler", () => {
		renderView();
		expect(screen.queryByTestId("gantt-bar-start-handle")).toBeNull();
		expect(screen.queryByTestId("gantt-bar-end-handle")).toBeNull();
	});

	it("reports a dragged bar or edge in whole days", () => {
		const onReschedule = vi.fn();
		const onOpenCard = renderView(vi.fn(), onReschedule);
		const bar = screen.getByRole("button", { name: /^Plan sprint: / });
		drag(bar, 96);
		expect(onReschedule).toHaveBeenLastCalledWith(
			columns[1].cards[0],
			"move",
			2,
		);
		fireEvent.click(bar);
		expect(onOpenCard).not.toHaveBeenCalled();
		const end = within(bar.parentElement as HTMLElement).getByTestId(
			"gantt-bar-end-handle",
		);
		drag(end, 48);
		expect(onReschedule).toHaveBeenLastCalledWith(
			columns[1].cards[0],
			"end",
			1,
		);
	});
});

describe("BoardTimelineView colours", () => {
	function renderColumns(cols: Column[]) {
		render(
			<BoardTimelineView
				columns={cols}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
				onOpenCard={() => {}}
			/>,
		);
	}

	it("paints each column in the colour its board column uses", () => {
		const dated = (id: number) => [card({ id, dueDate: "2026-12-10" })];
		// The Software Dev template: board order differs from the hue order.
		renderColumns([
			column({
				id: 11,
				title: "Backlog",
				color: "powder-blue",
				cards: dated(1),
			}),
			column({ id: 12, title: "To Do", color: "pale-sky", cards: dated(2) }),
			column({ id: 13, title: "Doing", color: "light-cyan", cards: dated(3) }),
			column({
				id: 14,
				title: "Review",
				color: "frozen-water",
				cards: dated(4),
			}),
			column({
				id: 15,
				title: "Shipped",
				color: "turquoise",
				isDone: true,
				cards: dated(5),
			}),
		]);
		const dots = screen
			.getAllByTestId("gantt-phase-dot")
			.map((dot) => dot.className.match(/bg-cat-(\w+)-500/)?.[1]);
		expect(dots).toEqual(["lavender", "peach", "sky", "butter", "mint"]);
		const bar = screen.getByRole("button", { name: /^Card 2:/ });
		expect(bar.className).toContain("text-cat-peach-700");
	});

	it("uses a custom column colour for its dot, band and bars", () => {
		renderColumns([
			column({
				id: 1,
				title: "Custom",
				color: "oklch(0.89 0.07 140)",
				cards: [card({ id: 1, dueDate: "2026-12-10" })],
			}),
		]);
		const dot = screen.getByTestId("gantt-phase-dot");
		expect(dot.style.backgroundColor).toContain("140");
		expect(
			screen.getByTestId("gantt-phase-header").style.backgroundColor,
		).toContain("140");
		const bar = screen.getByRole("button", { name: /^Card 1:/ });
		expect(bar.style.getPropertyValue("--roadmap-accent")).toContain("140");
	});
});
