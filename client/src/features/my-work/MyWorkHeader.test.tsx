// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MyWorkHeader from "./MyWorkHeader";

afterEach(cleanup);

function renderHeader(
	overrides: Partial<Parameters<typeof MyWorkHeader>[0]> = {},
) {
	const props = {
		loading: false,
		onRefresh: vi.fn(),
		onNewTask: vi.fn(),
		newTaskDisabled: false,
		...overrides,
	};
	render(<MyWorkHeader {...props} />);
	return props;
}

describe("MyWorkHeader", () => {
	it("shows an icon tile beside the My Work title", () => {
		renderHeader();
		const title = screen.getByRole("heading", { level: 1, name: "My Work" });
		const header = title.closest("header") as HTMLElement;
		const tile = header.querySelector('span[aria-hidden="true"] svg')
			?.parentElement as HTMLElement;
		expect(tile).toBeTruthy();
		expect(tile.className).toMatch(/\bbg-primary-100\b/);
		expect(screen.getByText("Assigned to you.")).toBeTruthy();
	});

	it("uses the primary atom for New task and the ghost atom for Refresh", () => {
		const props = renderHeader();
		const newTask = screen.getByRole("button", { name: "New task" });
		expect(newTask.className).toMatch(/\bbg-ink\b/);
		expect(newTask.className).toMatch(/\brounded-full\b/);
		fireEvent.click(newTask);
		expect(props.onNewTask).toHaveBeenCalled();

		const refresh = screen.getByRole("button", { name: "Refresh My Work" });
		expect(refresh.className).toMatch(/\brounded-full\b/);
		expect(refresh.className).toContain("hover:bg-primary-100");
		expect(refresh.className).toContain("text-primary-700");
		fireEvent.click(refresh);
		expect(props.onRefresh).toHaveBeenCalled();
	});

	it("keeps the disabled New task hint and the refreshing state", () => {
		renderHeader({ newTaskDisabled: true, loading: true });
		const newTask = screen.getByRole("button", { name: "New task" });
		expect((newTask as HTMLButtonElement).disabled).toBe(true);
		expect(newTask.getAttribute("aria-describedby")).toBe(
			"my-work-new-task-hint",
		);
		expect(
			screen.getByText("Join or create a workspace to add tasks"),
		).toBeTruthy();
		expect(screen.getByText("Refreshing…")).toBeTruthy();
	});
});
