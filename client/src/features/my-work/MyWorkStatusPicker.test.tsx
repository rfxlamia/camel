import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { resetMyWorkMutationsForTests } from "../../shared/workItemMutations";
import type { TrackerVocabulary } from "../../types";
import MyWorkRow from "./MyWorkRow";
import { resetMyWorkCelebrationsForTests } from "./myWorkCelebration";
import { sourceItem } from "./myWorkTestSupport";
import { resetMyWorkInProgressFailuresForTests } from "./useMyWorkInProgress";

const STATUSES: TrackerVocabulary[] = [
	{
		id: 11,
		kind: "status",
		name: "Todo",
		position: 1,
		colour: "#ccc",
		category: "backlog",
		slot: "todo",
	},
	{
		id: 12,
		kind: "status",
		name: "In Progress",
		position: 2,
		colour: "#ccc",
		category: "started",
		slot: "in_progress",
	},
	{
		id: 13,
		kind: "status",
		name: "Done",
		position: 3,
		colour: "#ccc",
		category: "completed",
		slot: "done",
	},
];

function backlogItem(overrides: Partial<MyWorkItem> = {}): MyWorkItem {
	return sourceItem(4, "tracker", "OR-4", {
		workspaceId: 7,
		statusCategory: "backlog",
		status: STATUSES[0],
		...overrides,
	});
}

function startedItem(overrides: Partial<MyWorkItem> = {}): MyWorkItem {
	return sourceItem(4, "tracker", "OR-4", {
		workspaceId: 7,
		statusCategory: "started",
		status: STATUSES[1],
		...overrides,
	});
}

function renderRow(
	item: MyWorkItem,
	props: Partial<Parameters<typeof MyWorkRow>[0]> = {},
) {
	return render(
		<ul>
			<MyWorkRow item={item} scope="active" {...props} />
		</ul>,
	);
}

const trigger = () => screen.getByRole("button", { name: "Change status" });
const choice = (name: string) => screen.getByRole("menuitemradio", { name });

async function openMenu() {
	fireEvent.click(trigger());
	await screen.findByRole("menu", { name: "Change status" });
}

async function waitForStatuses() {
	await waitFor(() =>
		expect(choice("In Progress").getAttribute("aria-disabled")).not.toBe(
			"true",
		),
	);
}

let listStatuses: ReturnType<typeof vi.spyOn>;
let updateWorkItem: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	listStatuses = vi
		.spyOn(api, "listTrackerVocabularies")
		.mockResolvedValue(STATUSES);
	updateWorkItem = vi
		.spyOn(api, "updateWorkItem")
		.mockImplementation(async (_ws, _key, body) => ({
			...startedItem(),
			version: (body.version ?? 1) + 1,
		}));
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	resetMyWorkMutationsForTests();
	resetMyWorkCelebrationsForTests();
	resetMyWorkInProgressFailuresForTests();
});

describe("My Work status picker", () => {
	it("opens a menu with In Progress and Done from the circle, with Tracker glyphs", async () => {
		renderRow(backlogItem());
		expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
		expect(trigger().getAttribute("aria-expanded")).toBe("false");
		await openMenu();
		expect(trigger().getAttribute("aria-expanded")).toBe("true");
		const items = screen.getAllByRole("menuitemradio");
		expect(items.map((el) => el.textContent)).toEqual(["In Progress", "Done"]);
		for (const el of items) expect(el.querySelector("svg")).toBeTruthy();
		expect(listStatuses).toHaveBeenCalledWith(7, "status");
	});

	it("opens from the keyboard with ArrowDown on the circle", async () => {
		renderRow(backlogItem());
		fireEvent.keyDown(trigger(), { key: "ArrowDown" });
		await screen.findByRole("menu", { name: "Change status" });
	});

	it("marks the current status and shows the progress glyph on a started row", async () => {
		renderRow(startedItem());
		expect(
			within(trigger()).getByTestId("my-work-status-glyph-progress"),
		).toBeTruthy();
		await openMenu();
		expect(choice("In Progress").getAttribute("aria-checked")).toBe("true");
		expect(choice("Done").getAttribute("aria-checked")).toBe("false");
	});

	it("closes on Escape with no mutation and returns focus to the circle", async () => {
		const mutation = vi.fn();
		renderRow(backlogItem(), { mutation });
		await openMenu();
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		expect(document.activeElement).toBe(trigger());
		expect(mutation).not.toHaveBeenCalled();
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("closes on an outside click with no mutation", async () => {
		const mutation = vi.fn();
		renderRow(backlogItem(), { mutation });
		await openMenu();
		fireEvent.mouseDown(document.body);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		expect(mutation).not.toHaveBeenCalled();
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("moves between enabled choices with the arrow keys", async () => {
		renderRow(backlogItem());
		await openMenu();
		await waitForStatuses();
		choice("In Progress").focus();
		fireEvent.keyDown(choice("In Progress"), { key: "ArrowDown" });
		expect(document.activeElement).toBe(choice("Done"));
		fireEvent.keyDown(choice("Done"), { key: "ArrowDown" });
		expect(document.activeElement).toBe(choice("In Progress"));
		fireEvent.keyDown(choice("In Progress"), { key: "End" });
		expect(document.activeElement).toBe(choice("Done"));
	});

	it("skips a disabled choice when moving with the keyboard", async () => {
		renderRow(
			backlogItem({
				canMarkDone: false,
				markDoneReason: "missing_done_mapping",
			}),
		);
		await openMenu();
		await waitForStatuses();
		choice("In Progress").focus();
		fireEvent.keyDown(choice("In Progress"), { key: "ArrowDown" });
		expect(document.activeElement).toBe(choice("In Progress"));
	});

	it("runs the existing Mark done path for Done and hides the row in Active", async () => {
		const mutation = vi.fn(async (_ws: number, item: MyWorkItem) => item);
		renderRow(backlogItem(), { mutation });
		await openMenu();
		fireEvent.click(choice("Done"));
		expect(mutation).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(screen.queryByTestId("my-work-row-7-OR-4")).toBeNull(),
		);
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("moves to In Progress through the shared status path, then refreshes", async () => {
		let finishRefresh: () => void = () => {};
		const onRefresh = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finishRefresh = resolve;
				}),
		);
		renderRow(backlogItem(), { onRefresh });
		await openMenu();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
		expect(updateWorkItem).toHaveBeenCalledWith(7, "OR-4", {
			statusId: 12,
			version: 1,
		});
		expect(screen.queryByRole("menu")).toBeNull();
		// Busy until the refreshed row (with its new version) arrives.
		expect(trigger().getAttribute("aria-busy")).toBe("true");
		expect((trigger() as HTMLButtonElement).disabled).toBe(true);
		await act(async () => finishRefresh());
		await waitFor(() => expect(trigger().getAttribute("aria-busy")).toBeNull());
	});

	it("does not mutate when the item is already In Progress", async () => {
		renderRow(startedItem());
		await openMenu();
		fireEvent.click(choice("In Progress"));
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("keeps In Progress unavailable while statuses load", async () => {
		listStatuses.mockReturnValue(new Promise(() => {}));
		renderRow(backlogItem());
		await openMenu();
		expect(choice("In Progress").getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(choice("In Progress"));
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("keeps In Progress unavailable when statuses fail to load", async () => {
		listStatuses.mockRejectedValue(new Error("offline"));
		renderRow(backlogItem());
		await openMenu();
		await waitFor(() => expect(listStatuses).toHaveBeenCalled());
		fireEvent.click(choice("In Progress"));
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("needs an in_progress slot for a board card", async () => {
		listStatuses.mockResolvedValue([
			STATUSES[0],
			{ ...STATUSES[1], slot: null },
			STATUSES[2],
		]);
		renderRow(
			sourceItem(17, "board", "AT-17", {
				workspaceId: 7,
				statusCategory: "backlog",
				status: STATUSES[0],
			}),
		);
		await openMenu();
		await waitFor(() => expect(listStatuses).toHaveBeenCalled());
		await act(async () => {});
		expect(choice("In Progress").getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(choice("In Progress"));
		expect(updateWorkItem).not.toHaveBeenCalled();
	});

	it("uses the first started status for a tracker item without slots", async () => {
		listStatuses.mockResolvedValue([
			{ ...STATUSES[0], slot: null },
			{ ...STATUSES[1], id: 21, slot: null, position: 5 },
			{ ...STATUSES[1], id: 22, slot: null, position: 3 },
		]);
		renderRow(backlogItem());
		await openMenu();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		await waitFor(() =>
			expect(updateWorkItem).toHaveBeenCalledWith(7, "OR-4", {
				statusId: 22,
				version: 1,
			}),
		);
	});

	it("keeps the circle usable for In Progress when Done is unavailable", async () => {
		const mutation = vi.fn();
		renderRow(
			backlogItem({
				canMarkDone: false,
				markDoneReason: "missing_done_mapping",
			}),
			{ mutation },
		);
		expect((trigger() as HTMLButtonElement).disabled).toBe(false);
		await openMenu();
		expect(choice("Done").getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(choice("Done"));
		expect(mutation).not.toHaveBeenCalled();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		await waitFor(() => expect(updateWorkItem).toHaveBeenCalledTimes(1));
	});

	it("explains a version conflict after a failed move", async () => {
		updateWorkItem.mockRejectedValue(
			new ApiError(
				"Someone else updated this item first.",
				409,
				"version_conflict",
			),
		);
		const onRefresh = vi.fn();
		renderRow(backlogItem(), { onRefresh });
		await openMenu();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		expect(
			await screen.findByText(
				"Someone else updated this item first — refreshed.",
			),
		).toBeTruthy();
		expect(onRefresh).toHaveBeenCalled();
	});

	it("shows the server's own message for any other failure", async () => {
		updateWorkItem.mockRejectedValue(
			new ApiError("WIP limit reached for this column", 409),
		);
		renderRow(backlogItem());
		await openMenu();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		expect(
			await screen.findByText("WIP limit reached for this column"),
		).toBeTruthy();
	});

	describe("when choices become available after opening", () => {
		function heldStatuses() {
			let resolve: (value: TrackerVocabulary[]) => void = () => {};
			listStatuses.mockReturnValue(
				new Promise<TrackerVocabulary[]>((r) => {
					resolve = r;
				}),
			);
			return (value: TrackerVocabulary[]) =>
				act(async () => {
					resolve(value);
				});
		}

		const doneUnavailable = () =>
			backlogItem({
				canMarkDone: false,
				markDoneReason: "missing_done_mapping",
			});

		it("moves keyboard focus to In Progress once it loads", async () => {
			const finish = heldStatuses();
			renderRow(doneUnavailable());
			fireEvent.keyDown(trigger(), { key: "ArrowDown" });
			const menu = await screen.findByRole("menu", { name: "Change status" });
			expect(document.activeElement).toBe(menu);
			await finish(STATUSES);
			await waitFor(() =>
				expect(document.activeElement).toBe(choice("In Progress")),
			);
		});

		it("closes on Tab while nothing in the menu is available yet", async () => {
			heldStatuses();
			renderRow(doneUnavailable());
			fireEvent.keyDown(trigger(), { key: "ArrowDown" });
			const menu = await screen.findByRole("menu", { name: "Change status" });
			fireEvent.keyDown(menu, { key: "Tab" });
			await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		});

		it("keeps focus on the choice the user is already on", async () => {
			const finish = heldStatuses();
			renderRow(backlogItem());
			fireEvent.keyDown(trigger(), { key: "ArrowDown" });
			await screen.findByRole("menu", { name: "Change status" });
			expect(document.activeElement).toBe(choice("Done"));
			await finish(STATUSES);
			expect(choice("In Progress").getAttribute("aria-disabled")).toBeNull();
			expect(document.activeElement).toBe(choice("Done"));
		});
	});

	it("keeps a failed move's explanation when the row is rebuilt by the refresh", async () => {
		updateWorkItem.mockRejectedValueOnce(
			new ApiError("WIP limit reached for this column", 409),
		);
		const first = renderRow(backlogItem());
		await openMenu();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		await screen.findByText("WIP limit reached for this column");

		first.unmount();
		renderRow(backlogItem());
		expect(screen.getByText("WIP limit reached for this column")).toBeTruthy();

		await openMenu();
		await waitForStatuses();
		fireEvent.click(choice("In Progress"));
		await waitFor(() =>
			expect(
				screen.queryByText("WIP limit reached for this column"),
			).toBeNull(),
		);
	});
});
