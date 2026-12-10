// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import MyWorkList from "./MyWorkList";
import { sourceItem } from "./myWorkTestSupport";

afterEach(() => cleanup());

function renderList(workspaceIds: number[]) {
	const items = workspaceIds.map((workspaceId, index) =>
		sourceItem(index + 1, "board", `AT-${index + 1}`, { workspaceId }),
	);
	render(<MyWorkList items={items} page={1} onPageChange={() => {}} />);
	return items;
}

describe("MyWorkList", () => {
	it("hides the workspace name when every listed item shares one workspace", () => {
		renderList([4, 4]);
		expect(screen.queryByText("Workspace 4")).toBeNull();
	});

	it("shows each row's workspace name when the list spans workspaces", () => {
		const [first, second] = renderList([4, 9]);
		const firstRow = screen.getByTestId(`my-work-row-4-board-${first.key}`);
		const secondRow = screen.getByTestId(`my-work-row-9-board-${second.key}`);
		expect(within(firstRow).getByText("Workspace 4")).toBeTruthy();
		expect(within(secondRow).getByText("Workspace 9")).toBeTruthy();
	});

	it("lays rows out as separate cards", () => {
		renderList([4, 4]);
		const list = screen
			.getByTestId("my-work-group-started")
			.querySelector("ul");
		expect(list?.className).toContain("gap-1.5");
		expect(list?.className).not.toContain("divide-y");
	});
});
