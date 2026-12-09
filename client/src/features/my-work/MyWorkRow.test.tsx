// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import MyWorkRow from "./MyWorkRow";

function makeItem(
	source: "board" | "tracker",
	overrides: Partial<MyWorkItem> = {},
): MyWorkItem {
	const key = source === "board" ? "AT-17" : "OR-4";
	const item: MyWorkItem = {
		id: source === "board" ? 17 : 4,
		key,
		title: `A title that stays readable for the ${source} item`,
		description: "",
		source,
		status: {
			id: source === "board" ? 17 : 4,
			kind: "status",
			name: "In progress",
			position: 1,
			colour: "#4e759d",
			category: "started",
			slot: "in_progress",
		},
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-09-11T00:00:00.000Z",
		updatedAt: "2026-09-11T00:00:00.000Z",
		workspace: {
			id: 7,
			name: "A workspace with a deliberately long display name",
			timezone: "UTC",
		},
		workspaceId: 7,
		workspaceName: "A workspace with a deliberately long display name",
		identity: { workspaceId: 7, source, key },
		statusCategory: "started",
		canMarkDone: true,
		markDoneReason: null,
		...(source === "board"
			? {
					columnName: "A board column with long metadata",
					dueDate: "2099-01-02",
				}
			: { endDate: "2099-01-04" }),
		...overrides,
	};
	return item;
}

afterEach(() => cleanup());

describe("MyWorkRow", () => {
	it.each([
		["board", "AT-17", "A board column with long metadata", "Jan 2"],
		["tracker", "OR-4", "In progress", "Jan 4"],
	] as const)("shows %s identity, title, and due date without source context", (source, key, context, dueLabel) => {
		const onSelect = vi.fn();
		render(
			<ul>
				<MyWorkRow item={makeItem(source)} compact onSelect={onSelect} />
			</ul>,
		);

		const row = screen.getByTestId(`my-work-row-7-${source}-${key}`);
		expect(row.className).toContain("rounded-lg");
		expect(row.className).toContain("shadow-sm");
		expect(row.className).not.toContain("border-b");
		const action = within(row).getByRole("button", {
			name: new RegExp(`Open ${key}`),
		});
		const keyElement = within(row).getByText(key);
		const titleElement = within(row).getByText(/A title that stays readable/);
		const doneAction = within(row).getByRole("button", {
			name: "Mark done",
		});
		expect(action.className).toContain("min-w-0");
		expect(action.className).toContain("active:bg-primary-100/55");
		expect(action.className).not.toContain("active:scale");
		expect(titleElement.compareDocumentPosition(keyElement)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		);
		expect(
			screen.queryByTestId(`my-work-status-7-${source}-${key}`),
		).toBeNull();
		expect(doneAction.className).toContain("motion-safe:active:scale-[0.97]");
		expect(within(row).queryByText("Board")).toBeNull();
		expect(within(row).queryByText("Tracker")).toBeNull();
		expect(within(row).queryByText("·")).toBeNull();
		expect(within(row).queryByText(context)).toBeNull();
		expect(
			within(row).queryByText(
				"A workspace with a deliberately long display name",
			),
		).toBeNull();
		expect(within(row).getByText(dueLabel)).toBeTruthy();

		fireEvent.click(action);
		expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ key }));
	});

	it("shows the workspace name when asked to", () => {
		render(
			<ul>
				<MyWorkRow item={makeItem("board")} showWorkspace />
			</ul>,
		);
		const row = screen.getByTestId("my-work-row-7-board-AT-17");
		const name = within(row).getByText(
			"A workspace with a deliberately long display name",
		);
		expect(name.getAttribute("title")).toBe(
			"A workspace with a deliberately long display name",
		);
		expect(within(row).queryByText("Board")).toBeNull();
	});

	describe("due chip", () => {
		afterEach(() => vi.useRealTimers());

		function renderDue(dueDate: string, overrides: Partial<MyWorkItem> = {}) {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));
			render(
				<ul>
					<MyWorkRow item={makeItem("board", { dueDate, ...overrides })} />
				</ul>,
			);
			return screen.getByTestId("my-work-row-7-board-AT-17");
		}

		it("marks an item due today with a warning chip", () => {
			const row = renderDue("2026-12-09");
			const chip = within(row).getByLabelText("Due today");
			expect(chip.textContent).toBe("Today");
			expect(chip.className).toContain("bg-warning-100");
			expect(chip.className).toContain("text-warning-900");
			expect(chip.className).toContain("rounded-full");
		});

		it("marks an overdue item with an error chip and no forced accent bar", () => {
			const row = renderDue("2026-12-01");
			const chip = within(row).getByLabelText("Overdue, due Dec 1");
			expect(chip.textContent).toBe("Overdue");
			expect(chip.className).toContain("bg-error-100");
			expect(chip.className).toContain("text-error-900");
			const accent = row.querySelector("[data-testid='my-work-accent']");
			expect(accent?.classList.contains("opacity-100")).toBe(false);
		});

		it("shows a later due date as a neutral chip", () => {
			const row = renderDue("2026-12-12");
			const chip = within(row).getByLabelText("Due Dec 12");
			expect(chip.textContent).toBe("Dec 12");
			expect(chip.className).toContain("bg-neutral-100");
			expect(chip.className).toContain("text-neutral-700");
		});

		it("keeps a finished item's late date neutral", () => {
			const row = renderDue("2026-12-01", {
				statusCategory: "completed",
				canMarkDone: false,
				markDoneReason: "terminal",
			});
			expect(within(row).queryByText("Overdue")).toBeNull();
			const chip = within(row).getByLabelText("Due Dec 1");
			expect(chip.className).toContain("bg-neutral-100");
		});
	});

	it("shows tags and assignees and describes the row button with them", () => {
		render(
			<ul>
				<MyWorkRow
					item={makeItem("board", {
						priority: {
							id: 9,
							kind: "priority",
							name: "High",
							position: 1,
							colour: "#c0392b",
						},
						labels: [
							{
								id: 1,
								kind: "label",
								name: "Bug",
								position: 1,
								colour: "#4e9d6a",
							},
						],
						checklist: { done: 1, total: 4 },
						assignees: [{ id: 3, username: "ana", displayName: "Ana Ruiz" }],
					})}
				/>
			</ul>,
		);
		const row = screen.getByTestId("my-work-row-7-board-AT-17");
		const action = within(row).getByRole("button", { name: /Open AT-17/ });
		const describedBy = action.getAttribute("aria-describedby");
		expect(describedBy).toBeTruthy();
		const tags = document.getElementById(describedBy as string);
		expect(tags?.textContent).toContain("Priority: High");
		expect(tags?.textContent).toContain("Bug");
		expect(tags?.textContent).toContain("Checklist: 1 of 4 done");
		expect(within(row).getByLabelText("Assigned to Ana Ruiz")).toBeTruthy();
	});

	it("leaves the row button undescribed without tags", () => {
		render(
			<ul>
				<MyWorkRow item={makeItem("board", { checklist: undefined })} />
			</ul>,
		);
		const action = screen.getByRole("button", { name: /Open AT-17/ });
		expect(action.getAttribute("aria-describedby")).toBeNull();
	});

	it("omits due chrome when the board item has no due date", () => {
		render(
			<ul>
				<MyWorkRow item={makeItem("board", { dueDate: null })} />
			</ul>,
		);

		const row = screen.getByTestId("my-work-row-7-board-AT-17");
		expect(within(row).queryByText("No due date")).toBeNull();
		expect(within(row).queryByLabelText(/^Due /)).toBeNull();
		expect(row.querySelector(".lucide-calendar-days")).toBeNull();
		expect(within(row).getByText("Open")).toBeTruthy();
	});

	it("collapses the action gutter when the item is already terminal", () => {
		render(
			<ul>
				<MyWorkRow
					item={makeItem("board", {
						canMarkDone: false,
						markDoneReason: "terminal",
						statusCategory: "completed",
						status: {
							id: 17,
							kind: "status",
							name: "Done",
							position: 1,
							colour: "#49814c",
							category: "completed",
							slot: "done",
						},
					})}
				/>
			</ul>,
		);

		const row = screen.getByTestId("my-work-row-7-board-AT-17");
		const gutter = row.querySelector("[data-testid='my-work-done-gutter']");
		expect(
			within(row).queryByRole("button", { name: /mark done/i }),
		).toBeNull();
		expect(gutter).toBeTruthy();
		expect(gutter?.className).toContain("[&:not(:has(*))]:hidden");
		expect(gutter?.childElementCount).toBe(0);
	});

	it("keeps a custom status badge when it differs from the group label", () => {
		const item = makeItem("board");
		item.status = { ...item.status, name: "Requested" };
		render(
			<ul>
				<MyWorkRow item={item} compact />
			</ul>,
		);

		const status = screen.getByTestId("my-work-status-7-board-AT-17");
		expect(status.textContent).toBe("Requested");
		expect(status.className).not.toContain("uppercase");
	});

	it.each([
		["Todo", "backlog"],
		["To Do", "backlog"],
		["Backlog", "backlog"],
		["Doing", "started"],
		["Completed", "completed"],
		["Cancelled", "canceled"],
	] as const)("treats the default status name %s as its group label", (name, category) => {
		const item = makeItem("board", {
			columnName: "To Do",
			statusCategory: category,
			canMarkDone: category === "backlog" || category === "started",
		});
		item.status = { ...item.status, name, category };
		render(
			<ul>
				<MyWorkRow item={item} compact />
			</ul>,
		);
		expect(screen.queryByTestId("my-work-status-7-board-AT-17")).toBeNull();
		expect(screen.queryByText(/^to\s?do$/i)).toBeNull();
	});
});
