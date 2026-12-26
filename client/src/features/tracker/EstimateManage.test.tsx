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
		getItemEstimate: vi.fn(),
		divideItemEstimate: vi.fn(),
		switchEstimateSource: vi.fn(),
		listAskablePeople: vi.fn(),
		askForEstimates: vi.fn(),
	},
}));
vi.mock("../../api", () => ({ api: apiMock }));
vi.mock("../../shared/ToastContext", () => ({ useShowToast: () => vi.fn() }));

import { ApiError } from "../../shared/apiRequest";
import {
	backlogStatus,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { TaskEstimate } from "./TaskEstimate";
import type { ItemEstimate, WorkItem } from "./trackerTypes";

const PARTS = { minutes: 90, missing: 2 };
const SUBTASKS = { minutes: 40, missing: 1 };
const estimate = (more: Partial<ItemEstimate> = {}): ItemEstimate => ({
	source: "assignees",
	...(more.source === "subtasks" ? SUBTASKS : PARTS),
	sources: { assignees: PARTS, subtasks: SUBTASKS },
	token: "first",
	canManage: true,
	canAsk: false,
	request: null,
	people: [
		{ id: 1, username: "budi", displayName: "Budi", minutes: 90 },
		{ id: 2, username: "citra", displayName: "Citra", minutes: null },
		{ id: 3, username: "maya", displayName: "Maya", minutes: null },
	],
	subtasks: [
		{ id: 11, key: "CA-11", title: "Copy", minutes: 40, missing: 0 },
		{ id: 12, key: "CA-12", title: "Images", minutes: null, missing: 1 },
	],
	...more,
});
const onChanged = vi.fn();
const task = (more: Partial<WorkItem> = {}) =>
	makeWorkItem({
		id: 10,
		status: backlogStatus,
		key: "CA-10",
		projectId: 3,
		...more,
	});
const view = (item = task(), revision = 1) => (
	<TaskEstimate
		workspaceId={7}
		item={item}
		projects={[makeProject({ id: 3, timeEstimatesEnabled: true })]}
		userId={3}
		revision={revision}
		onChanged={onChanged}
	/>
);

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));
const open = async (name: string) => {
	const opener = await screen.findByRole("button", { name });
	opener.focus();
	fireEvent.click(opener);
	return within(screen.getByRole("dialog"));
};
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (hours: string, minutes = "") => {
	fireEvent.change(field("Hours"), { target: { value: hours } });
	fireEvent.change(field("Minutes"), { target: { value: minutes } });
};
const preview = () =>
	within(screen.getByRole("list", { name: "Preview" }))
		.getAllByRole("listitem")
		.map(({ textContent }) => textContent);
const changed = () =>
	new ApiError("Someone else changed this first.", 409, "estimate_changed");
const alertText = async () => (await screen.findByRole("alert")).textContent;
const dialogGone = () =>
	waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

beforeEach(() => {
	apiMock.getItemEstimate.mockResolvedValue(estimate());
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("Divide equally", () => {
	it("previews each part with the old value, then saves on Enter", async () => {
		render(view());
		await open("Divide equally");
		expect(document.activeElement).toBe(field("Hours"));
		expect([field("Hours").value, field("Minutes").value]).toEqual(["1", "30"]);
		type("10");
		expect(preview()).toEqual([
			"Budiwas 1h 30m3h 20m",
			"Citra3h 20m",
			"Maya3h 20m",
		]);
		type("", "100");
		expect(screen.queryByRole("list", { name: "Preview" })).toBeNull();
		type("1", "40");
		expect(preview()).toEqual(["Budiwas 1h 30m34m", "Citra33m", "Maya33m"]);

		apiMock.divideItemEstimate.mockResolvedValue(estimate({ missing: 0 }));
		const form = field("Hours").closest("form")!;
		fireEvent.submit(form);
		fireEvent.submit(form);
		await dialogGone();
		expect(apiMock.divideItemEstimate.mock.calls).toEqual([
			[7, "CA-10", { minutes: 100, token: "first" }],
		]);
		expect(onChanged).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(document.activeElement).toBe(button("Divide equally")),
		);
	});

	it("sends nothing on Cancel or without a time", async () => {
		render(view());
		await open("Divide equally");
		type("", "");
		press("Save");
		expect(await alertText()).toBe("Enter hours or minutes.");
		press("Cancel");
		await dialogGone();
		expect(apiMock.divideItemEstimate).not.toHaveBeenCalled();
	});

	it("keeps its preview under a live update, and makes a fresh one when refused", async () => {
		const { rerender } = render(view());
		await open("Divide equally");
		type("2");
		const fresh = estimate({ token: "second" });
		fresh.people = [{ ...fresh.people[0], minutes: 15 }, fresh.people[2]];
		apiMock.getItemEstimate.mockResolvedValue(fresh);
		rerender(view(task()));
		await screen.findByText("15m");
		expect(preview()).toEqual(["Budiwas 1h 30m40m", "Citra40m", "Maya40m"]);

		apiMock.divideItemEstimate.mockRejectedValueOnce(changed());
		press("Save");
		expect(await alertText()).toBe(
			"This estimate changed. Check the new preview, then confirm again.",
		);
		expect(preview()).toEqual(["Budiwas 15m1h", "Maya1h"]);
		apiMock.divideItemEstimate.mockResolvedValue(fresh);
		press("Save");
		await dialogGone();
		expect(
			apiMock.divideItemEstimate.mock.calls.map(([, , body]) => body),
		).toEqual([
			{ minutes: 120, token: "first" },
			{ minutes: 120, token: "second" },
		]);
	});

	it.each([
		["the source changed", { source: "subtasks" as const }],
		["nobody is assigned", { people: [] }],
		["the person is no manager any more", { canManage: false }],
	])("closes and says why when %s", async (_name, now) => {
		render(view());
		await open("Divide equally");
		apiMock.getItemEstimate.mockResolvedValue(estimate(now));
		apiMock.divideItemEstimate.mockRejectedValueOnce(changed());
		press("Save");
		await dialogGone();
		expect(await alertText()).toBe("Someone else changed this first.");
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("heading", { name: "Estimate" }),
			),
		);
	});

	it("keeps the time when the server or the fresh preview cannot be reached", async () => {
		render(view());
		await open("Divide equally");
		type("2");
		apiMock.divideItemEstimate.mockRejectedValueOnce(new TypeError("offline"));
		press("Save");
		expect(await alertText()).toBe(
			"Couldn't save the estimate. Check your connection and try again.",
		);
		apiMock.divideItemEstimate.mockRejectedValueOnce(changed());
		apiMock.getItemEstimate.mockRejectedValueOnce(new TypeError("offline"));
		press("Save");
		await waitFor(async () =>
			expect(await alertText()).toBe(
				"This estimate changed, and the new one couldn't be loaded. Try again.",
			),
		);
		expect(field("Hours").value).toBe("2");
	});

	it("cannot be closed while it saves", async () => {
		let answer: (value: ItemEstimate) => void = () => {};
		apiMock.divideItemEstimate.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		render(view());
		await open("Divide equally");
		press("Save");
		fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
		press("Cancel");
		press("Close");
		screen.getByRole("dialog");
		await act(async () => answer(estimate()));
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("Switching the source", () => {
	it("previews both estimates and what they lack, then switches", async () => {
		render(view());
		const dialog = await open("Count Subtasks instead");
		const [now, after] = [
			dialog.getByText("Now: its assignees").parentElement,
			dialog.getByText("After: its Subtasks").parentElement,
		];
		expect(now?.textContent).toBe(
			"Now: its assignees1h 30m so far, 2 not estimatedNot estimated: Citra, Maya",
		);
		expect(after?.textContent).toBe(
			"After: its Subtasks40m so far, 1 not estimatedNot fully estimated: CA-12 Images",
		);
		const switched = estimate({ source: "subtasks", token: "second" });
		apiMock.switchEstimateSource.mockResolvedValue(switched);
		apiMock.getItemEstimate.mockResolvedValue(switched);
		press("Switch");
		await screen.findByText("Adds up its Subtasks.");
		expect(apiMock.switchEstimateSource).toHaveBeenCalledWith(7, "CA-10", {
			source: "subtasks",
			token: "first",
		});
		expect(onChanged).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(document.activeElement).toBe(button("Count assignees instead")),
		);
		expect(screen.queryByRole("button", { name: "Divide equally" })).toBeNull();
	});

	it("changes nothing on Cancel", async () => {
		render(view());
		await open("Count Subtasks instead");
		press("Cancel");
		await dialogGone();
		expect(apiMock.switchEstimateSource).not.toHaveBeenCalled();
		screen.getByText("1h 30m");
	});

	it("shows a fresh preview, also when no Subtask is left", async () => {
		render(view());
		const dialog = await open("Count Subtasks instead");
		const none = { minutes: null, missing: 1 };
		apiMock.getItemEstimate.mockResolvedValue(
			estimate({
				token: "second",
				subtasks: [],
				sources: { assignees: PARTS, subtasks: none },
			}),
		);
		apiMock.switchEstimateSource.mockRejectedValueOnce(changed());
		press("Switch");
		await dialog.findByText("No Subtasks to count.");
		expect(await alertText()).toContain("Check the new preview");
		apiMock.switchEstimateSource.mockResolvedValue(estimate());
		press("Switch");
		await dialogGone();
		expect(apiMock.switchEstimateSource).toHaveBeenLastCalledWith(7, "CA-10", {
			source: "subtasks",
			token: "second",
		});
	});

	it("closes when someone else switched it", async () => {
		render(view());
		await open("Count Subtasks instead");
		apiMock.getItemEstimate.mockResolvedValue(estimate({ source: "subtasks" }));
		apiMock.switchEstimateSource.mockRejectedValueOnce(changed());
		press("Switch");
		await dialogGone();
		expect(await alertText()).toBe("Someone else changed this first.");
	});

	it("says when nobody is assigned on the way back", async () => {
		apiMock.getItemEstimate.mockResolvedValue(
			estimate({ source: "subtasks", people: [] }),
		);
		render(view());
		const dialog = await open("Count assignees instead");
		dialog.getByText("Nobody is assigned.");
	});

	it("is not offered for a Subtask, or without Subtasks to count", async () => {
		const parent = { id: 2, key: "CA-2", title: "Dark mode" };
		render(view(task({ parent })));
		await screen.findByRole("button", { name: "Divide equally" });
		expect(screen.queryByRole("button", { name: /^Count/ })).toBeNull();
		cleanup();
		apiMock.getItemEstimate.mockResolvedValue(estimate({ subtasks: [] }));
		render(view());
		await screen.findByRole("button", { name: "Divide equally" });
		expect(screen.queryByRole("button", { name: /^Count/ })).toBeNull();
	});
});

describe("Ask for estimates", () => {
	it("asks for this item and loads the estimate again", async () => {
		// One assignee and no Subtasks: there is nothing else to manage.
		const alone = { people: [estimate().people[1]], subtasks: [] };
		apiMock.getItemEstimate.mockResolvedValue(
			estimate({ ...alone, canAsk: true }),
		);
		apiMock.listAskablePeople.mockResolvedValue({
			people: [{ id: 2, displayName: "Citra", missing: 1, asked: 0 }],
		});
		apiMock.askForEstimates.mockResolvedValue({ people: [] });
		render(view());
		const dialog = await open("Ask for estimates");
		await dialog.findByRole("checkbox", { name: "Citra" });
		const loads = apiMock.getItemEstimate.mock.calls.length;
		press("Ask");
		await dialogGone();
		expect(apiMock.askForEstimates).toHaveBeenCalledWith(
			7,
			{ key: "CA-10" },
			{ userIds: [2], dueDate: null },
		);
		await waitFor(() =>
			expect(apiMock.getItemEstimate).toHaveBeenCalledTimes(loads + 1),
		);
		await waitFor(() =>
			expect(document.activeElement).toBe(button("Ask for estimates")),
		);
	});

	it("is not offered when nobody can be asked", async () => {
		render(view());
		await screen.findByRole("button", { name: "Divide equally" });
		expect(
			screen.queryByRole("button", { name: "Ask for estimates" }),
		).toBeNull();
	});
});
