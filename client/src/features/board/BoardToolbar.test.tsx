import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Column } from "../../types";
import { BoardToolbar } from "./BoardToolbar";
import { NO_BACKLOG_MESSAGE } from "./taskBacklog";

const doing: Column = {
	id: 2,
	title: "Doing",
	position: 2,
	wipLimit: null,
	policy: "",
	isDone: false,
	statusRole: "in_progress",
	isSignable: false,
	signableAssigneeId: null,
	color: null,
	cards: [],
};

afterEach(cleanup);

function renderToolbar(columns: Column[] | null, onNewTask = vi.fn()) {
	render(
		<BoardToolbar
			columns={columns}
			boardViewMode="board"
			setBoardViewMode={vi.fn()}
			onNewTask={onNewTask}
		/>,
	);
	return onNewTask;
}

describe("BoardToolbar New task (#425)", () => {
	it("is pending while columns are still loading", () => {
		const onNewTask = renderToolbar(null);
		const button = screen.getByRole("button", { name: "New task" });
		expect((button as HTMLButtonElement).disabled).toBe(true);
		expect(button.getAttribute("aria-busy")).toBe("true");
		expect(screen.queryByRole("status")).toBeNull();
		expect(screen.queryByText(NO_BACKLOG_MESSAGE)).toBeNull();
		fireEvent.click(button);
		expect(onNewTask).not.toHaveBeenCalled();
	});

	it("still says the Backlog is missing once loaded columns have none", () => {
		renderToolbar([doing]);
		const button = screen.getByRole("button", { name: "New task" });
		expect((button as HTMLButtonElement).disabled).toBe(true);
		expect(button.getAttribute("aria-busy")).toBeNull();
		expect(screen.getByRole("status").textContent).toBe(NO_BACKLOG_MESSAGE);
	});
});
