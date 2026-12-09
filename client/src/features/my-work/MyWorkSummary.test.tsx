import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	beginMyWorkMutation,
	resetMyWorkMutationsForTests,
} from "../../shared/workItemMutations";
import MyWorkSummary from "./MyWorkSummary";
import { item } from "./myWorkTestSupport";

describe("MyWorkSummary", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-09T05:00:00.000Z"));
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		resetMyWorkMutationsForTests();
	});

	it("shows the hero count and hides zero pills", () => {
		render(
			<MyWorkSummary
				items={[
					item(1, "started", { endDate: "2026-12-10" }),
					item(2, "backlog", { endDate: "2026-12-12" }),
					item(3, "backlog"),
				]}
			/>,
		);
		const region = screen.getByRole("region", { name: "Summary" });
		expect(
			within(region).getByTestId("my-work-summary-due-week").textContent,
		).toBe("2");
		expect(within(region).queryByText(/due today/)).toBeNull();
		expect(within(region).queryByText(/overdue/)).toBeNull();
		expect(
			within(region).getByTestId("my-work-summary-in-progress").textContent,
		).toBe("1");
		expect(
			within(region).getByTestId("my-work-summary-not-started").textContent,
		).toBe("2");
	});

	it("shows today and overdue pills when present", () => {
		render(
			<MyWorkSummary
				items={[
					item(1, "backlog", { endDate: "2026-12-09" }),
					item(2, "backlog", { endDate: "2026-12-01" }),
				]}
			/>,
		);
		expect(screen.getByText("1 due today")).toBeTruthy();
		expect(screen.getByText("1 overdue")).toBeTruthy();
	});

	it.each([
		[[], "All caught up!", /hero-caught-up/],
		[
			[item(1, "backlog", { endDate: "2026-12-10" })],
			"You're on track.",
			/hero-on-track/,
		],
		[
			Array.from({ length: 6 }, (_, index) =>
				item(index + 1, "backlog", { endDate: "2026-12-11" }),
			),
			"A busy week.",
			/hero-busy/,
		],
	])("matches the hero illustration and copy to the load (%#)", (items, title, image) => {
		const { container } = render(<MyWorkSummary items={items} />);
		expect(screen.getByText(title)).toBeTruthy();
		const hero = screen.getByTestId("my-work-summary-hero");
		const illustration = hero.querySelector("img");
		expect(illustration?.getAttribute("alt")).toBe("");
		expect(illustration?.getAttribute("src")).toMatch(image);
		expect(container.querySelectorAll("img")).toHaveLength(3);
	});

	it("tints stat cards by group with a title, note and corner illustration", () => {
		render(<MyWorkSummary items={[item(1, "started")]} />);
		const cases = [
			["in-progress", "bg-cat-butter-100", "In motion.", "Keep them moving."],
			[
				"not-started",
				"bg-cat-lavender-100",
				"All clear.",
				"Nothing waiting to start.",
			],
		] as const;
		for (const [card, surface, title, note] of cases) {
			const root = screen.getByTestId(`my-work-summary-card-${card}`);
			expect(root.className).toContain(surface);
			expect(root.className).toContain("overflow-hidden");
			expect(within(root).getByText(title)).toBeTruthy();
			expect(within(root).getByText(note)).toBeTruthy();
			const illustration = root.querySelector("img");
			expect(illustration?.getAttribute("alt")).toBe("");
			expect(illustration?.className).toContain("absolute");
		}
	});

	it("drops an item while its mark-done mutation is pending", () => {
		const pending = item(1, "started", { endDate: "2026-12-10" });
		const { rerender } = render(
			<MyWorkSummary items={[pending, item(2, "started")]} />,
		);
		expect(screen.getByTestId("my-work-summary-in-progress").textContent).toBe(
			"2",
		);
		beginMyWorkMutation(pending);
		rerender(<MyWorkSummary items={[pending, item(2, "started")]} />);
		expect(screen.getByTestId("my-work-summary-in-progress").textContent).toBe(
			"1",
		);
		expect(screen.getByTestId("my-work-summary-due-week").textContent).toBe(
			"0",
		);
	});
});
