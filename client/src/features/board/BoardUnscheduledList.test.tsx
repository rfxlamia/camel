// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardUnscheduledList from "./BoardUnscheduledList";
import type { Card } from "./boardTypes";

afterEach(cleanup);

function card(id: number, title: string): Card {
	return {
		id,
		columnId: 1,
		title,
		description: "",
		position: id,
		version: 1,
		createdAt: "",
		updatedAt: "",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		startDate: null,
		assignees: [],
	};
}

describe("BoardUnscheduledList", () => {
	it("lists each card as a button that opens it", () => {
		const onOpenCard = vi.fn();
		const cards = [card(1, "Write brief"), card(2, "Pick vendor")];
		render(<BoardUnscheduledList cards={cards} onOpenCard={onOpenCard} />);
		const section = screen.getByRole("region", { name: "Unscheduled" });
		const buttons = within(section).getAllByRole("button");
		expect(buttons.map((b) => b.textContent)).toEqual([
			"Write brief",
			"Pick vendor",
		]);
		fireEvent.click(buttons[1]);
		expect(onOpenCard).toHaveBeenCalledWith(cards[1]);
		for (const button of buttons) {
			expect(button.getAttribute("aria-roledescription")).toBeNull();
		}
	});

	it("renders nothing without cards", () => {
		const { container } = render(
			<BoardUnscheduledList cards={[]} onOpenCard={vi.fn()} />,
		);
		expect(container.innerHTML).toBe("");
	});
});
