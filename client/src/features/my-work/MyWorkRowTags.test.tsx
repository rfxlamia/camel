import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { RowAvatars, RowTags } from "./MyWorkRowTags";
import { item } from "./myWorkTestSupport";

afterEach(() => cleanup());

function vocab(id: number, name: string, colour: string, kind = "label") {
	return {
		id,
		kind: kind as "label",
		name,
		position: id,
		colour,
	};
}

function withTags(overrides: Partial<MyWorkItem>): MyWorkItem {
	return item(1, "started", overrides);
}

describe("RowTags", () => {
	it("names a Subtask's Task (#476)", () => {
		const parent = { id: 2, key: "CAM-2", title: "Launch" };
		render(<RowTags id="t" item={withTags({ parent })} />);
		expect(document.getElementById("t")?.textContent).toContain(
			"Subtask of CAM-2 Launch",
		);
	});

	it("renders nothing without priority, labels or checklist", () => {
		const { container } = render(
			<RowTags id="t" item={withTags({ checklist: undefined })} />,
		);
		expect(container.firstChild).toBeNull();
	});

	it("shows the priority first with a flag and screen-reader prefix", () => {
		render(
			<RowTags
				id="t"
				item={withTags({
					priority: vocab(9, "High", "oklch(70% 0.15 5)", "priority"),
					labels: [vocab(1, "Bug", "oklch(70% 0.15 160)")],
				})}
			/>,
		);
		const priority = screen.getByTestId("my-work-priority");
		expect(priority.textContent).toBe("Priority: High");
		expect(priority.querySelector(".lucide-flag")).toBeTruthy();
		expect(priority.className).toContain("text-cat-rose-700");
		expect(priority.className).not.toContain("bg-");
		expect(
			priority.compareDocumentPosition(screen.getByText("Bug")) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("shows two labels as colour tags and folds the rest into +N", () => {
		render(
			<RowTags
				id="t"
				item={withTags({
					labels: [
						vocab(1, "Bug", "oklch(70% 0.15 160)"),
						vocab(2, "Design", "oklch(70% 0.15 290)"),
						vocab(3, "Backend", "oklch(70% 0.15 235)"),
					],
				})}
			/>,
		);
		const bug = screen.getByText("Bug");
		expect(bug.className).toContain("bg-cat-mint-200");
		expect(bug.className).toContain("truncate");
		expect(screen.getByText("Design")).toBeTruthy();
		expect(screen.queryByText("Backend")).toBeNull();
		const more = screen.getByTestId("my-work-more-labels");
		expect(more.textContent).toContain("+1");
		expect(more.textContent).toContain("1 more label: Backend");
		expect(more.getAttribute("title")).toBe("Backend");
	});

	it("shows exactly two labels without a +N chip", () => {
		render(
			<RowTags
				id="t"
				item={withTags({
					labels: [vocab(1, "Bug", "#4e759d"), vocab(2, "Design", "#4e759d")],
				})}
			/>,
		);
		expect(screen.queryByTestId("my-work-more-labels")).toBeNull();
	});

	it("shows checklist progress as a bar with text", () => {
		render(
			<RowTags id="t" item={withTags({ checklist: { done: 2, total: 5 } })} />,
		);
		const checklist = screen.getByTestId("my-work-checklist");
		expect(checklist.textContent).toContain("Checklist: 2 of 5 done");
		expect(checklist.textContent).toContain("2/5");
		const fill = checklist.querySelector<HTMLElement>(
			"[data-testid='my-work-checklist-fill']",
		);
		expect(fill?.style.width).toBe("40%");
	});

	it("clamps checklist progress and hides an empty checklist", () => {
		const { rerender } = render(
			<RowTags id="t" item={withTags({ checklist: { done: 7, total: 5 } })} />,
		);
		expect(screen.getByTestId("my-work-checklist-fill").style.width).toBe(
			"100%",
		);
		rerender(
			<RowTags id="t" item={withTags({ checklist: { done: 0, total: 0 } })} />,
		);
		expect(screen.queryByTestId("my-work-checklist")).toBeNull();
	});
});

describe("RowAvatars", () => {
	const people = [1, 2, 3, 4].map((id) => ({
		id,
		username: `user${id}`,
		displayName: `Person ${id}`,
	}));

	it("stacks up to three avatars and folds the rest into +N", () => {
		render(<RowAvatars assignees={people} />);
		expect(screen.getByLabelText("Assigned to Person 1")).toBeTruthy();
		expect(screen.getByLabelText("Assigned to Person 3")).toBeTruthy();
		expect(screen.queryByLabelText("Assigned to Person 4")).toBeNull();
		const more = screen.getByTestId("my-work-more-assignees");
		expect(more.textContent).toContain("+1");
		expect(more.getAttribute("title")).toBe("Person 4");
	});

	it("shows exactly three avatars without +N and nothing for none", () => {
		const { container, rerender } = render(
			<RowAvatars assignees={people.slice(0, 3)} />,
		);
		expect(screen.queryByTestId("my-work-more-assignees")).toBeNull();
		rerender(<RowAvatars assignees={[]} />);
		expect(container.firstChild).toBeNull();
	});
});
