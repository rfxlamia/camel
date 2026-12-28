import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SprintTasksList } from "./SprintTasksList";
import type { SprintHistoryTask } from "./trackerSprintApi";

afterEach(cleanup);

const task = (
	id: number,
	changes: Partial<SprintHistoryTask> = {},
): SprintHistoryTask => ({
	id,
	key: `PD-${id}`,
	title: `Task ${id}`,
	fromStart: true,
	outcome: "completed",
	destination: null,
	estimate: null,
	...changes,
});
const tasks = (
	n: number,
	exceptions: Record<number, Partial<SprintHistoryTask>> = {},
) => Array.from({ length: n }, (_, i) => task(i + 1, exceptions[i + 1]));
const visible = () => screen.queryByRole("list", { name: "Tasks of Sprint 2" });
const show = (list: SprintHistoryTask[], limited = true) =>
	render(
		<SprintTasksList tasks={list} sprintName="Sprint 2" limited={limited} />,
	);

describe("SprintTasksList in Reports", () => {
	it("shows only the exceptions and sums up the rest", () => {
		show(
			tasks(29, {
				3: { outcome: "removed" },
				4: { outcome: "canceled" },
				11: { outcome: "moved_on", destination: "Sprint 3" },
			}),
		);
		const rows = within(visible() as HTMLElement).getAllByRole("listitem");
		expect(rows.map((row) => row.textContent)).toEqual([
			"PD-3Task 3Removed",
			"PD-4Task 4Canceled",
			"PD-11Task 11Moved to Sprint 3",
		]);
		expect(screen.getByText("26 completed as planned")).toBeTruthy();
	});

	it("counts a task added later as an exception even when completed", () => {
		show(tasks(8, { 6: { fromStart: false } }));
		const rows = within(visible() as HTMLElement).getAllByRole("listitem");
		expect(rows).toHaveLength(1);
		expect(rows[0].textContent).toContain("Added later");
		expect(screen.getByText("7 completed as planned")).toBeTruthy();
	});

	it("shows no rows when every task was completed as planned", () => {
		show(tasks(29));
		expect(visible()).toBeNull();
		expect(screen.getByText("29 completed as planned")).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "View all 29 tasks" }),
		).toBeTruthy();
	});

	it("shows at most five exceptions and says how many are not shown", () => {
		const exceptions = Object.fromEntries(
			[2, 3, 4, 5, 6, 7, 8, 9].map((id) => [
				id,
				{ outcome: "canceled" as const },
			]),
		);
		show(tasks(29, exceptions));
		expect(
			within(visible() as HTMLElement).getAllByRole("listitem"),
		).toHaveLength(5);
		expect(screen.getByText("24 more tasks")).toBeTruthy();
	});

	it("shows every task, without a button, when there are five or fewer", () => {
		show(tasks(5));
		expect(
			within(visible() as HTMLElement).getAllByRole("listitem"),
		).toHaveLength(5);
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.queryByText(/completed as planned|more tasks/)).toBeNull();
	});

	it("renders a task without a key", () => {
		show(tasks(7, { 1: { key: null, outcome: "removed" } }));
		const row = within(visible() as HTMLElement).getByRole("listitem");
		expect(row.textContent).toBe("Task 1Removed");
	});

	it("opens every task in a scrollable popover and closes it with Escape", async () => {
		show(tasks(29, { 3: { outcome: "removed" } }));
		const trigger = screen.getByRole("button", { name: "View all 29 tasks" });
		fireEvent.click(trigger);
		const dialog = await screen.findByRole("dialog", {
			name: "All tasks of Sprint 2",
		});
		const all = within(dialog).getByRole("list", {
			name: "All tasks of Sprint 2",
		});
		expect(all.children).toHaveLength(29);
		expect(dialog.className).toContain("overflow-y-auto");
		await waitFor(() => expect(document.activeElement).toBe(dialog));
		fireEvent.keyDown(document, { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(document.activeElement).toBe(trigger);
	});

	it("closes one popover when another opens", async () => {
		render(
			<>
				<SprintTasksList tasks={tasks(9)} sprintName="Sprint 1" limited />
				<SprintTasksList tasks={tasks(12)} sprintName="Sprint 2" limited />
			</>,
		);
		fireEvent.click(screen.getByRole("button", { name: "View all 9 tasks" }));
		await screen.findByRole("dialog", { name: "All tasks of Sprint 1" });
		const second = screen.getByRole("button", { name: "View all 12 tasks" });
		fireEvent.mouseDown(second);
		fireEvent.click(second);
		await screen.findByRole("dialog", { name: "All tasks of Sprint 2" });
		expect(
			screen.queryByRole("dialog", { name: "All tasks of Sprint 1" }),
		).toBeNull();
	});
});

describe("SprintTasksList in Planning", () => {
	it("keeps one row per task", () => {
		show(tasks(29), false);
		expect(
			within(visible() as HTMLElement).getAllByRole("listitem"),
		).toHaveLength(29);
		expect(screen.queryByRole("button")).toBeNull();
	});
});
