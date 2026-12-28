import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DailyWorkloadChanges } from "./DailyWorkloadChanges";
import { burndownOf, steadyDays } from "./sprintBurndown.test-support";

afterEach(cleanup);

const longSprint = () =>
	burndownOf([
		...steadyDays(8),
		{ added: 2, completed: 1 },
		...steadyDays(7),
		{ reopened: 1, completed: 1 },
		...steadyDays(6),
		{ canceled: 1, completed: 1 },
		...steadyDays(6),
	]);
const list = () => screen.getByRole("list", { name: "Daily workload changes" });

describe("DailyWorkloadChanges on a long sprint", () => {
	it("shows at most five rows however many days the sprint has", () => {
		render(<DailyWorkloadChanges data={longSprint()} />);
		expect(list().children).toHaveLength(5);
	});

	it("keeps the latest day visible and merges steady days into one row", () => {
		render(<DailyWorkloadChanges data={longSprint()} />);
		const rows = Array.from(list().children).map((row) => row.textContent);
		expect(rows.at(-1)).toContain("6 days");
		expect(rows.at(-1)).toContain("12 tasks remaining");
		expect(rows.at(-1)).toContain("completed per day");
		expect(rows.at(-1)).toContain("30 Mar");
	});

	it("opens every day in a scrollable popover and closes it with Escape", async () => {
		render(<DailyWorkloadChanges data={longSprint()} />);
		const trigger = screen.getByRole("button", { name: /View all 30 days/ });
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		fireEvent.click(trigger);
		const dialog = await screen.findByRole("dialog", {
			name: "All daily workload changes",
		});
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		const all = within(dialog).getByRole("list", {
			name: "All daily workload changes",
		});
		expect(all.children).toHaveLength(30);
		expect(dialog.className).toContain("overflow-y-auto");
		expect(dialog.className).toContain("max-h-");
		await waitFor(() => expect(document.activeElement).toBe(dialog));
		fireEvent.keyDown(document, { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(document.activeElement).toBe(trigger);
	});

	it("closes the popover on a press outside it", async () => {
		render(<DailyWorkloadChanges data={longSprint()} />);
		fireEvent.click(screen.getByRole("button", { name: /View all 30 days/ }));
		await screen.findByRole("dialog");
		fireEvent.mouseDown(document.body);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});
});

describe("DailyWorkloadChanges on a short sprint", () => {
	it("keeps one row per day and offers no popover", () => {
		render(
			<DailyWorkloadChanges
				data={burndownOf([{ added: 1 }, { completed: 1 }, { removed: 1 }])}
			/>,
		);
		expect(list().children).toHaveLength(3);
		expect(screen.queryByRole("button", { name: /View all/ })).toBeNull();
	});

	it("shows no button when steady days fit in five rows", () => {
		render(<DailyWorkloadChanges data={burndownOf(steadyDays(30))} />);
		expect(list().children).toHaveLength(1);
		expect(list().textContent).toContain("30 days");
		expect(screen.queryByRole("button", { name: /View all/ })).toBeNull();
	});

	it("renders an empty list for a sprint with no days", () => {
		render(<DailyWorkloadChanges data={burndownOf([])} />);
		expect(list().children).toHaveLength(0);
	});

	it("labels a run of quiet days without a completed figure", () => {
		render(<DailyWorkloadChanges data={burndownOf(steadyDays(3, 0))} />);
		expect(list().textContent).toContain("No changes");
		expect(list().textContent).toContain("3 days");
	});
});

describe("DailyWorkloadChanges in hours", () => {
	it("writes the pace of a run in hours", () => {
		const data = burndownOf(
			[{ completed: 60 }, { completed: 60 }, { completed: 60 }],
			{ unit: "time", start: 600 },
		);
		for (const day of data.days) day.tasks.completed = 1;
		render(<DailyWorkloadChanges data={data} />);
		expect(list().children).toHaveLength(1);
		expect(list().textContent).toContain("1h");
		expect(list().textContent).toContain("completed per day");
		expect(list().textContent).toContain("3 days");
	});
});
