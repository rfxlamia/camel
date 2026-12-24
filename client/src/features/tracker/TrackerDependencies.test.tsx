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

const { apiMock } = vi.hoisted(() => ({
	apiMock: {
		listWorkItems: vi.fn(),
		getWorkItem: vi.fn(),
		listTrackerDependencies: vi.fn(),
		createTrackerDependency: vi.fn(),
		deleteTrackerDependency: vi.fn(),
	},
}));
vi.mock("../../api", () => ({ api: apiMock }));

import { ApiError } from "../../shared/apiRequest";
import { TrackerDependencies } from "./TrackerDependencies";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type { WorkItem } from "./trackerTypes";

const task = (id: number, title: string, extra: Partial<WorkItem> = {}) =>
	({
		id,
		key: `CA-${id}`,
		title,
		description: "",
		source: "tracker",
		projectId: 1,
		phaseId: null,
		status: { id: 1, name: "Backlog", category: "backlog" },
		priority: null,
		labels: [],
		assignees: [],
		startDate: null,
		endDate: null,
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		...extra,
	}) as unknown as WorkItem;

const design = task(1, "Design");
const build = task(2, "Build");
const ship = task(3, "Ship");
const review = task(4, "Review", { source: "board" });
const elsewhere = task(5, "Elsewhere", { projectId: 2 });

let links: { predecessorId: number; successorId: number }[];
let trackerEvent: (event: LiveItemEvent) => void;
let cardEvent: (event: LiveItemEvent) => void;
const subscribeTrackerEvents = (h: typeof trackerEvent) => {
	trackerEvent = h;
	return () => {};
};
const subscribeCardEvents = (h: typeof cardEvent) => {
	cardEvent = h;
	return () => {};
};
const onOpenItem = vi.fn();
const onChanged = vi.fn();

const view = (item: WorkItem) => (
	<TrackerDependencies
		workspaceId={7}
		item={item}
		subscribeTrackerEvents={subscribeTrackerEvents}
		subscribeCardEvents={subscribeCardEvents}
		onOpenItem={onOpenItem}
		onChanged={onChanged}
	/>
);
const group = (name: "Blocked by" | "Blocks") =>
	within(screen.getByRole("group", { name }));
const addButton = (name: "Blocked by" | "Blocks") =>
	group(name).getByRole("button", { name: /^Add task/ });
const settled = () =>
	waitFor(() => expect(screen.queryByText("Loading linked tasks…")).toBeNull());
async function show(item = build) {
	const result = render(view(item));
	await settled();
	return result;
}

beforeEach(() => {
	links = [];
	apiMock.listWorkItems.mockResolvedValue([
		design,
		build,
		ship,
		review,
		elsewhere,
	]);
	apiMock.listTrackerDependencies.mockImplementation(async () => ({
		dependencies: [...links],
	}));
	apiMock.createTrackerDependency.mockImplementation(
		async (_ws: number, _p: number, link: (typeof links)[number]) => {
			links.push(link);
			return link;
		},
	);
	apiMock.deleteTrackerDependency.mockImplementation(
		async (_ws: number, _p: number, link: (typeof links)[number]) => {
			links = links.filter(
				(l) =>
					l.predecessorId !== link.predecessorId ||
					l.successorId !== link.successorId,
			);
		},
	);
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("TrackerDependencies", () => {
	it("lists several tasks on each side and opens one", async () => {
		links = [
			{ predecessorId: 1, successorId: 2 },
			{ predecessorId: 4, successorId: 2 },
			{ predecessorId: 2, successorId: 3 },
			{ predecessorId: 1, successorId: 3 },
		];
		await show();
		expect(group("Blocked by").getAllByRole("listitem")).toHaveLength(2);
		expect(group("Blocks").getAllByRole("listitem")).toHaveLength(1);
		fireEvent.click(group("Blocks").getByRole("button", { name: "CA-3 Ship" }));
		expect(onOpenItem).toHaveBeenCalledWith("CA-3");
	});

	it.each([
		["Blocked by", { predecessorId: 1, successorId: 2 }],
		["Blocks", { predecessorId: 2, successorId: 1 }],
	] as const)("adds from %s in the right direction", async (name, link) => {
		await show();
		fireEvent.click(addButton(name));
		fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		await group(name).findByRole("button", { name: "CA-1 Design" });
		expect(apiMock.createTrackerDependency).toHaveBeenCalledWith(7, 1, link);
		expect(onChanged).toHaveBeenCalledTimes(1);
	});

	it("removes a link and moves focus to that group's add button", async () => {
		links = [{ predecessorId: 1, successorId: 2 }];
		await show();
		fireEvent.click(
			screen.getByRole("button", {
				name: "Remove CA-1 Design from Blocked by",
			}),
		);
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: "CA-1 Design" })).toBeNull(),
		);
		expect(apiMock.deleteTrackerDependency).toHaveBeenCalledWith(7, 1, {
			predecessorId: 1,
			successorId: 2,
		});
		await waitFor(() =>
			expect(document.activeElement).toBe(addButton("Blocked by")),
		);
		expect(onChanged).toHaveBeenCalledTimes(1);
	});

	it.each([400, 409])("shows the server's reason for a %i", async (status) => {
		await show();
		apiMock.createTrackerDependency.mockRejectedValueOnce(
			new ApiError("This would make a loop.", status),
		);
		fireEvent.click(addButton("Blocked by"));
		fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"This would make a loop.",
		);
		expect(screen.queryByRole("button", { name: "CA-1 Design" })).toBeNull();
		expect(onChanged).not.toHaveBeenCalled();
	});

	it("drops a row someone else removed, keeps the reason and the focus", async () => {
		links = [{ predecessorId: 1, successorId: 2 }];
		await show();
		apiMock.deleteTrackerDependency.mockImplementationOnce(async () => {
			links = [];
			throw new ApiError("Dependency not found", 404);
		});
		fireEvent.click(
			screen.getByRole("button", {
				name: "Remove CA-1 Design from Blocked by",
			}),
		);
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: "CA-1 Design" })).toBeNull(),
		);
		expect(screen.getByRole("alert").textContent).toBe("Dependency not found");
		await waitFor(() =>
			expect(document.activeElement).toBe(addButton("Blocked by")),
		);
	});

	it("shows a general message when the server gave no reason", async () => {
		await show();
		apiMock.createTrackerDependency.mockRejectedValueOnce(new TypeError("x"));
		fireEvent.click(addButton("Blocks"));
		fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't save the link. Check your connection and try again.",
		);
	});

	it.each([
		["goes when the save ends", null],
		["gives way to a refusal", "This would make a loop."],
	])("sends one change at a time; the notice %s", async (_name, refusal) => {
		links = [{ predecessorId: 4, successorId: 2 }];
		await show();
		let finish = () => {};
		apiMock.createTrackerDependency.mockImplementationOnce(
			() =>
				new Promise<void>((resolve, reject) => {
					finish = () =>
						refusal ? reject(new ApiError(refusal, 409)) : resolve();
				}),
		);
		fireEvent.click(addButton("Blocked by"));
		fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		expect(screen.queryByRole("alert")).toBeNull();
		fireEvent.click(addButton("Blocked by"));
		fireEvent.click(screen.getByRole("option", { name: /Ship/ }));
		fireEvent.click(screen.getByRole("button", { name: /^Remove CA-4/ }));
		expect(apiMock.createTrackerDependency).toHaveBeenCalledTimes(1);
		expect(apiMock.deleteTrackerDependency).not.toHaveBeenCalled();
		expect(screen.getByRole("alert").textContent).toBe(
			"Still saving the last change. Try again in a moment.",
		);
		await act(async () => finish());
		expect(screen.queryByRole("alert")?.textContent ?? null).toBe(refusal);
	});

	it("searches for a typed digit instead of picking by number", async () => {
		await show();
		fireEvent.click(addButton("Blocked by"));
		const input = screen.getByRole("combobox");
		expect(fireEvent.keyDown(input, { key: "1" })).toBe(true);
		expect(apiMock.createTrackerDependency).not.toHaveBeenCalled();
		expect(screen.getByRole("combobox")).toBe(input);
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["DesignCA-1", "ShipCA-3", "ReviewCA-4"]);
	});

	it("offers only this project's other, not yet linked tasks", async () => {
		links = [{ predecessorId: 1, successorId: 2 }];
		await show();
		fireEvent.click(addButton("Blocked by"));
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual([
			expect.stringContaining("Ship"),
			expect.stringContaining("Review"),
		]);
	});

	it("adds with the keyboard, finding the task by key", async () => {
		await show();
		fireEvent.click(addButton("Blocked by"));
		const input = screen.getByRole("combobox");
		fireEvent.change(input, { target: { value: "CA-3" } });
		fireEvent.keyDown(input, { key: "Enter" });
		await group("Blocked by").findByRole("button", { name: "CA-3 Ship" });
		expect(document.activeElement).toBe(addButton("Blocked by"));
	});

	it("follows links changed elsewhere", async () => {
		await show();
		links = [{ predecessorId: 1, successorId: 2 }];
		act(() => trackerEvent({ type: "tracker.project.updated" }));
		await group("Blocked by").findByRole("button", { name: "CA-1 Design" });
	});

	it("follows a linked board card's rename and delete", async () => {
		links = [{ predecessorId: 4, successorId: 2 }];
		await show();
		apiMock.getWorkItem.mockResolvedValue({
			...review,
			title: "Final review",
			version: 2,
		});
		act(() => cardEvent({ type: "card.updated", payload: { key: "CA-4" } }));
		await screen.findByRole("button", { name: "CA-4 Final review" });
		act(() => cardEvent({ type: "card.deleted", payload: { key: "CA-4" } }));
		expect(
			screen.queryByRole("button", { name: "CA-4 Final review" }),
		).toBeNull();
	});

	it("shows no empty text until both loads finish", async () => {
		let finish: (items: WorkItem[]) => void = () => {};
		apiMock.listWorkItems.mockImplementation(
			() => new Promise((resolve) => (finish = resolve)),
		);
		render(view(build));
		await act(async () => {});
		expect(screen.queryByText("No tasks linked.")).toBeNull();
		expect(screen.getByText("Loading linked tasks…")).toBeTruthy();
		await act(async () => finish([design, build]));
		await settled();
		expect(screen.getAllByText("No tasks linked.")).toHaveLength(2);
	});

	it.each([
		"listWorkItems",
		"listTrackerDependencies",
	] as const)("says so when %s fails", async (method) => {
		apiMock[method].mockRejectedValue(new Error("down"));
		render(view(build));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load linked tasks. Reload the page to try again.",
		);
		expect(screen.queryByText("No tasks linked.")).toBeNull();
	});

	it("explains that a task needs a project first", () => {
		render(view({ ...build, projectId: null } as WorkItem));
		expect(
			screen.getByText("Add this task to a project to link it to other tasks."),
		).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
		expect(apiMock.listTrackerDependencies).not.toHaveBeenCalled();
	});

	it("ignores the old project's answers after a project change", async () => {
		const { rerender } = await show();
		let finish = () => {};
		apiMock.createTrackerDependency.mockImplementationOnce(
			() => new Promise<void>((resolve) => (finish = resolve)),
		);
		fireEvent.click(addButton("Blocked by"));
		fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		rerender(view({ ...build, projectId: 2, version: 2 } as WorkItem));
		await settled();
		links = [{ predecessorId: 1, successorId: 2 }];
		await act(async () => finish());
		expect(screen.queryByRole("button", { name: "CA-1 Design" })).toBeNull();
	});

	describe("schedule conflicts", () => {
		const dated = (item: WorkItem, startDate: string, endDate: string) => ({
			...item,
			startDate,
			endDate,
		});
		const early = dated(design, "2026-12-08", "2026-12-10");
		const text = "Dates conflict: CA-2 starts Dec 10, CA-1 ends Dec 10.";

		beforeEach(() => {
			links = [{ predecessorId: 1, successorId: 2 }];
			apiMock.listWorkItems.mockResolvedValue([
				early,
				dated(build, "2026-12-10", "2026-12-12"),
			]);
		});

		it("names the conflict on the successor's page until the dates change", async () => {
			const { rerender } = await show(dated(build, "2026-12-10", "2026-12-12"));
			expect(group("Blocked by").getByText(text)).toBeTruthy();
			rerender(
				view({ ...dated(build, "2026-12-11", "2026-12-12"), version: 2 }),
			);
			expect(screen.queryByText(/Dates conflict/)).toBeNull();
		});

		it("names it on the predecessor's page too", async () => {
			await show(early);
			expect(group("Blocks").getByText(text)).toBeTruthy();
		});

		it("does not mark a successor that starts later", async () => {
			apiMock.listWorkItems.mockResolvedValue([
				early,
				dated(build, "2026-12-11", "2026-12-12"),
			]);
			await show(early);
			expect(screen.queryByText(/Dates conflict/)).toBeNull();
		});

		it("follows someone else's date change to either task", async () => {
			const card = (item: WorkItem) =>
				({ ...item, source: "board" }) as WorkItem;
			const here = card(dated(build, "2026-12-11", "2026-12-12"));
			apiMock.listWorkItems.mockResolvedValue([card(early), here]);
			await show(here);
			expect(screen.queryByText(/Dates conflict/)).toBeNull();

			apiMock.getWorkItem.mockResolvedValue({
				...here,
				startDate: "2026-12-10",
				version: 2,
			});
			act(() => cardEvent({ type: "card.updated", payload: { key: "CA-2" } }));
			await screen.findByText(text);

			apiMock.getWorkItem.mockResolvedValue({
				...card(early),
				endDate: "2026-12-09",
				version: 2,
			});
			act(() => cardEvent({ type: "card.updated", payload: { key: "CA-1" } }));
			await waitFor(() =>
				expect(screen.queryByText(/Dates conflict/)).toBeNull(),
			);
		});
	});
});
