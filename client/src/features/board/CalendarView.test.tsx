import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Card, Column } from "../../types";
import CalendarView from "./CalendarView";

const navigate = vi.fn();
vi.mock("react-router", async () => {
	const actual = await vi.importActual("react-router");
	return { ...actual, useNavigate: () => navigate };
});

function makeCard(overrides: Partial<Card> = {}): Card {
	return {
		id: 1,
		columnId: 1,
		title: "Deploy fix",
		description: "",
		position: 1024,
		version: 3,
		createdAt: "2026-08-01T00:00:00.000Z",
		updatedAt: "2026-08-01T00:00:00.000Z",
		startedAt: null,
		doneAt: null,
		dueDate: "2026-08-15",
		assignees: [],
		...overrides,
	};
}

function todoColumn(cards: Card[]): Column {
	return {
		id: 1,
		title: "Todo",
		position: 0,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards,
	};
}

const cols: Column[] = [
	todoColumn([
		makeCard({
			id: 42,
			title: "Deploy fix",
			dueDate: "2026-08-15",
			version: 3,
		}),
		makeCard({
			id: 10,
			title: "Overdue task",
			dueDate: "2026-08-01",
			doneAt: null,
		}),
		makeCard({ id: 20, title: "Solo card", dueDate: "2026-08-20", version: 1 }),
		makeCard({ id: 21, title: "Alpha", dueDate: "2026-08-25", version: 1 }),
		makeCard({ id: 22, title: "Beta", dueDate: "2026-08-25", version: 1 }),
	]),
];

function renderCalendar(columns: Column[] = cols, saveCard = vi.fn()) {
	return render(
		<MemoryRouter>
			<CalendarView
				columns={columns}
				onOpenCard={vi.fn()}
				saveCard={saveCard}
			/>
		</MemoryRouter>,
	);
}

describe("CalendarView display", () => {
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		vi.useRealTimers();
	});

	it("defaults to current month with prev/next/Today navigation", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		renderCalendar();
		expect(screen.getByText(/August 2026/i)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: /next/i }));
		expect(screen.getByText(/September 2026/i)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: /today/i }));
		expect(screen.getByText(/August 2026/i)).toBeTruthy();
	});

	it("renders card on its due date cell", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		renderCalendar();
		const aug15 = screen.getByTestId("date-cell-2026-08-15");
		expect(aug15.textContent).toMatch(/Deploy fix/);
	});

	it.each([
		["2026-08-28", "ArrowRight", "2026-08-29"],
		["2026-08-28", "ArrowDown", "2026-09-04"],
		["2026-09-04", "ArrowDown", null],
		[null, "ArrowUp", "2026-09-04"],
	] as const)("moves from %s with one %s press to %s", async (dueDate, arrow, targetDate) => {
		vi.setSystemTime(new Date("2026-08-03"));
		const saveCard = vi.fn().mockResolvedValue("saved");
		const chipId = dueDate === null ? "tray-card-42" : "calendar-card-42";
		const rects: Record<string, DOMRect> = {
			[chipId]:
				dueDate === null
					? new DOMRect(582, 216, 440, 18)
					: new DOMRect(736, dueDate === "2026-08-28" ? 20 : 116, 132, 18),
			"date-2026-08-28": new DOMRect(730, 0, 146, 96),
			"date-2026-08-29": new DOMRect(876, 0, 146, 96),
			"date-2026-09-03": new DOMRect(584, 96, 146, 96),
			"date-2026-09-04": new DOMRect(730, 96, 146, 96),
			"date-2026-09-05": new DOMRect(876, 96, 146, 96),
			"unscheduled-tray": new DOMRect(0, 192, 1022, 80),
		};
		const rect = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockImplementation(function (this: HTMLElement) {
				return rects[this.id] ?? new DOMRect();
			});
		try {
			renderCalendar([todoColumn([makeCard({ id: 42, dueDate })])], saveCard);
			const chip = screen.getByRole("button", { name: "Deploy fix" });
			chip.focus();
			fireEvent.keyDown(chip, { code: "Space", key: " " });
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 0));
			});
			fireEvent.keyDown(chip, { code: arrow, key: arrow });
			fireEvent.keyDown(chip, { code: "Space", key: " " });
			await waitFor(() =>
				expect(saveCard).toHaveBeenCalledWith(42, {
					dueDate: targetDate,
					version: 3,
				}),
			);
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			rect.mockRestore();
		}
	});

	it("shows red overdue indicator on date cell for overdue not-done card", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		renderCalendar();
		const aug1 = screen.getByTestId("date-cell-2026-08-01");
		expect(
			aug1.querySelector('[data-testid="overdue-indicator"]'),
		).toBeTruthy();
	});

	it("opens modal when multiple cards share a date", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		renderCalendar();
		fireEvent.click(
			screen.getByRole("button", { name: "View tasks for August 25, 2026" }),
		);
		expect(screen.getByRole("dialog")).toBeTruthy();
		expect(screen.getByText("Alpha")).toBeTruthy();
		expect(screen.getByText("Beta")).toBeTruthy();
	});

	it("opens modal listing all 6 cards when six share a date", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		const sixOnOneDay = [
			todoColumn(
				Array.from({ length: 6 }, (_, i) =>
					makeCard({
						id: 100 + i,
						title: `Task ${i + 1}`,
						dueDate: "2026-08-20",
						version: 1,
					}),
				),
			),
		];
		renderCalendar(sixOnOneDay);
		fireEvent.click(
			screen.getByRole("button", { name: "View tasks for August 20, 2026" }),
		);
		expect(screen.getByRole("dialog")).toBeTruthy();
		for (let i = 1; i <= 6; i++) {
			expect(screen.getByText(`Task ${i}`)).toBeTruthy();
		}
	});

	it("shows +N more overflow when more than two cards on a date", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		const overflowCols = [
			todoColumn([
				makeCard({ id: 1, title: "One", dueDate: "2026-08-10" }),
				makeCard({ id: 2, title: "Two", dueDate: "2026-08-10" }),
				makeCard({ id: 3, title: "Three", dueDate: "2026-08-10" }),
			]),
		];
		renderCalendar(overflowCols);
		const cell = screen.getByTestId("date-cell-2026-08-10");
		expect(cell.textContent).toMatch(/\+1 more/);
	});

	it("navigates to card detail when single card on date", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		renderCalendar();
		fireEvent.click(
			screen.getByRole("button", { name: "View tasks for August 20, 2026" }),
		);
		expect(navigate).toHaveBeenCalledWith("/board/card/20");
	});

	it("does not show overdue indicator when card is done", () => {
		vi.setSystemTime(new Date("2026-08-03"));
		const doneCols: Column[] = [
			{
				...cols[0]!,
				cards: [
					makeCard({
						id: 30,
						title: "Shipped",
						dueDate: "2026-08-01",
						doneAt: "2026-08-02T00:00:00Z",
					}),
				],
			},
		];
		renderCalendar(doneCols);
		const aug1 = screen.getByTestId("date-cell-2026-08-01");
		expect(aug1.querySelector('[data-testid="overdue-indicator"]')).toBeNull();
	});
});
