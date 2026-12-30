import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { resetMyWorkMutationsForTests } from "../../shared/workItemMutations";
import MyWorkRow from "./MyWorkRow";
import { resetMyWorkCelebrationsForTests } from "./myWorkCelebration";
import { chooseDoneFromRow } from "./myWorkStatusPicker.test-support";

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
		columnId: source === "board" ? 1 : null,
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
		identity: { workspaceId: 7, key },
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

afterEach(() => {
	cleanup();
	resetMyWorkMutationsForTests();
	resetMyWorkCelebrationsForTests();
});

describe("MyWorkRow", () => {
	it("lets the title wrap and moves the due date below on narrow rows (#253)", () => {
		render(
			<ul>
				<MyWorkRow item={makeItem("board")} compact onSelect={vi.fn()} />
			</ul>,
		);
		const action = screen.getByRole("button", { name: /Open AT-17/ });
		const title = within(action).getByText(/A title that stays readable/);
		const classes = (el: Element) => el.className.split(/\s+/);
		expect(classes(action)).toContain("flex-wrap");
		expect(classes(title.parentElement!)).toContain("basis-48");
		expect(classes(title)).toContain("line-clamp-2");
		expect(classes(title)).not.toContain("truncate");
		expect(classes(title)).not.toContain("block");
	});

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

		const row = screen.getByTestId(`my-work-row-7-${key}`);
		expect(row.className).toContain("rounded-lg");
		expect(row.className).toContain("shadow-sm");
		expect(row.className).not.toContain("border-b");
		const action = within(row).getByRole("button", {
			name: new RegExp(`Open ${key}`),
		});
		const keyElement = within(row).getByText(key);
		const titleElement = within(row).getByText(/A title that stays readable/);
		const doneAction = within(row).getByRole("button", {
			name: "Change status",
		});
		expect(action.className).toContain("min-w-0");
		expect(action.className).toContain("active:bg-primary-100/55");
		expect(action.className).not.toContain("active:scale");
		expect(titleElement.compareDocumentPosition(keyElement)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		);
		expect(screen.queryByTestId(`my-work-status-7-${key}`)).toBeNull();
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
		const row = screen.getByTestId("my-work-row-7-AT-17");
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
			return screen.getByTestId("my-work-row-7-AT-17");
		}

		it("marks an item due today with a warning chip", () => {
			const row = renderDue("2026-12-09");
			const chip = within(row).getByLabelText("Due today");
			expect(chip.textContent).toBe("Today");
			expect(chip.className).toContain("bg-warning-100");
			expect(chip.className).toContain("text-warning-900");
			expect(chip.className).toContain("rounded-pill");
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
			expect(chip.className).not.toContain("bg-");
			expect(chip.className).toContain("text-neutral-600");
		});

		it("keeps a finished item's late date neutral", () => {
			const row = renderDue("2026-12-01", {
				statusCategory: "completed",
				canMarkDone: false,
				markDoneReason: "terminal",
			});
			expect(within(row).queryByText("Overdue")).toBeNull();
			const chip = within(row).getByLabelText("Due Dec 1");
			expect(chip.className).toContain("text-neutral-600");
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
		const row = screen.getByTestId("my-work-row-7-AT-17");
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

		const row = screen.getByTestId("my-work-row-7-AT-17");
		expect(within(row).queryByText("No due date")).toBeNull();
		expect(within(row).queryByLabelText(/^Due /)).toBeNull();
		expect(row.querySelector(".lucide-calendar-days")).toBeNull();
		expect(within(row).queryByText("Open")).toBeNull();
	});

	it("shows a static mark instead of Mark done when the item is terminal", () => {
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

		const row = screen.getByTestId("my-work-row-7-AT-17");
		expect(
			within(row).queryByRole("button", { name: /mark done/i }),
		).toBeNull();
		expect(within(row).getByTestId("my-work-status-static")).toBeTruthy();
		expect(row.querySelector("[data-testid='my-work-done-gutter']")).toBeNull();
		expect(within(row).getByText(/A title/).className).toContain(
			"line-through",
		);
	});

	it("lays the row out compactly: toggle, title + one meta line, due and avatars together", () => {
		render(
			<ul>
				<MyWorkRow
					item={makeItem("board", {
						priority: {
							id: 9,
							kind: "priority",
							name: "High",
							position: 1,
							colour: "oklch(70% 0.15 5)",
						},
						assignees: [{ id: 3, username: "ana", displayName: "Ana Ruiz" }],
					})}
				/>
			</ul>,
		);
		const row = screen.getByTestId("my-work-row-7-AT-17");
		expect(row.className).toContain("group/row");
		expect(row.className).toContain("hover:bg-primary-100/35");
		const toggle = within(row).getByRole("button", { name: "Change status" });
		const open = within(row).getByRole("button", { name: /Open AT-17/ });
		expect(
			toggle.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(open.contains(toggle)).toBe(false);
		expect(open.className).not.toContain("bg-white");
		const accent = within(row).getByTestId("my-work-accent");
		expect(accent.className).toContain(
			"group-has-[button:focus-visible]/row:opacity-100",
		);
		const meta = within(row).getByTestId("my-work-meta");
		expect(within(meta).getByText("AT-17")).toBeTruthy();
		expect(within(meta).getByTestId("my-work-priority")).toBeTruthy();
		const end = within(row).getByTestId("my-work-end");
		expect(within(end).getByLabelText("Due Jan 2")).toBeTruthy();
		expect(within(end).getByLabelText("Assigned to Ana Ruiz")).toBeTruthy();
		expect(end.className).toContain("whitespace-nowrap");
		expect(row.querySelector("[data-testid='my-work-done-strip']")).toBeNull();
	});

	it("celebrates a Mark done in All scope: check draws, title strikes, success message", async () => {
		const item = makeItem("board");
		const done = {
			...item,
			version: 2,
			statusCategory: "completed" as const,
			canMarkDone: false,
			markDoneReason: "terminal" as const,
			status: {
				...item.status,
				name: "Done",
				category: "completed" as const,
				slot: "done" as const,
			},
		};
		const mutation = vi.fn().mockResolvedValue(done);
		render(
			<ul>
				<MyWorkRow item={item} scope="all" mutation={mutation} />
			</ul>,
		);
		chooseDoneFromRow();
		const check = await screen.findByTestId("my-work-done-check");
		expect(check.getAttribute("class")).toContain("animate-check-draw");
		const title = screen.getByText(/A title that stays readable/);
		expect(title.className).toContain("line-through");
		expect(title.className).toContain("animate-strike-in");
		expect(screen.getByRole("status").textContent).toBe("Marked done.");

		// A later remount (page change, scope switch) keeps the done mark but
		// does not announce "Marked done." again.
		cleanup();
		render(
			<ul>
				<MyWorkRow item={item} scope="all" mutation={mutation} />
			</ul>,
		);
		expect(screen.getByTestId("my-work-done-check")).toBeTruthy();
		expect(screen.queryByRole("status")).toBeNull();
		expect(screen.queryByTestId("my-work-done-strip")).toBeNull();
	});

	it("shows why Done is unavailable in the strip, keeping the circle usable", () => {
		render(
			<ul>
				<MyWorkRow
					item={makeItem("board", {
						canMarkDone: false,
						markDoneReason: "missing_done_mapping",
					})}
				/>
			</ul>,
		);
		const row = screen.getByTestId("my-work-row-7-AT-17");
		const strip = within(row).getByTestId("my-work-done-strip");
		const toggle = within(row).getByRole("button", { name: "Change status" });
		const reason = within(strip).getByRole("note");
		expect(reason.id).toBe(toggle.getAttribute("aria-describedby"));
		// In Progress may still be possible, so only the Done choice is off.
		expect((toggle as HTMLButtonElement).disabled).toBe(false);
	});

	it("keeps a custom status badge when it differs from the group label", () => {
		const item = makeItem("board");
		item.status = { ...item.status, name: "Requested" };
		render(
			<ul>
				<MyWorkRow item={item} compact />
			</ul>,
		);

		const status = screen.getByTestId("my-work-status-7-AT-17");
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
		expect(screen.queryByTestId("my-work-status-7-AT-17")).toBeNull();
		expect(screen.queryByText(/^to\s?do$/i)).toBeNull();
	});
});
