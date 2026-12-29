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
		saveEstimatePart: vi.fn(),
		saveEstimateDraft: vi.fn(),
	},
}));
vi.mock("../../api", () => ({ api: apiMock }));

import { ApiError } from "../../shared/apiRequest";
import {
	backlogStatus,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { TaskEstimate } from "./TaskEstimate";
import type { ItemEstimate } from "./trackerTypes";

const estimate = (
	budi: number | null,
	citra: number | null,
	more: Partial<ItemEstimate> = {},
): ItemEstimate => {
	const known = [budi, citra].filter((part) => part !== null);
	const figures = {
		minutes: known.length ? known.reduce((a, b) => a + b, 0) : null,
		missing: 2 - known.length,
	};
	return {
		source: "assignees",
		...figures,
		sources: { assignees: figures, subtasks: { minutes: null, missing: 1 } },
		token: "t",
		canManage: true,
		canAsk: false,
		request: null,
		people: [
			{ id: 1, username: "budi", displayName: "Budi", minutes: budi },
			{ id: 2, username: "citra", displayName: "Citra", minutes: citra },
		],
		subtasks: [],
		...more,
	};
};
const project = makeProject({ id: 3, timeEstimatesEnabled: true });
const task = () =>
	makeWorkItem({ id: 10, status: backlogStatus, key: "CA-10", projectId: 3 });
const onChanged = vi.fn();
const view = (item = task()) => (
	<TaskEstimate
		workspaceId={7}
		item={item}
		projects={[project]}
		userId={1}
		revision={0}
		onChanged={onChanged}
	/>
);

const row = (name: string) =>
	within(screen.getByText(name).closest("li") as HTMLElement);
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (hours: string, minutes: string) => {
	fireEvent.change(field("Hours"), { target: { value: hours } });
	fireEvent.change(field("Minutes"), { target: { value: minutes } });
};
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const open = async (name: string) =>
	fireEvent.click(await screen.findByRole("button", { name }));
/** The server has this from now on, and answers the next save with it. */
const serverHas = (next: ItemEstimate) => {
	apiMock.getItemEstimate.mockResolvedValue(next);
	apiMock.saveEstimatePart.mockResolvedValueOnce(next);
};

beforeEach(() => {
	apiMock.getItemEstimate.mockResolvedValue(estimate(0, null));
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("TaskEstimate", () => {
	it("tells zero from unknown, and what the total leaves out", async () => {
		render(view());
		await screen.findByText("0m so far, 1 not estimated");
		row("Budi").getByText("0m");
		row("Citra").getByText("Not estimated");
	});

	it("saves hours and minutes, zero, and nothing", async () => {
		render(view());
		await open("Set Citra's estimate");
		expect(document.activeElement).toBe(field("Hours"));
		expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
		type("2", "30");
		serverHas(estimate(0, 150));
		press("Save");
		await screen.findByText("2h 30m", { selector: "p" });
		expect(apiMock.saveEstimatePart).toHaveBeenLastCalledWith(7, "CA-10", 2, {
			minutes: 150,
			from: null,
		});
		expect(onChanged).toHaveBeenCalledTimes(1);
		expect(document.activeElement?.textContent).toBe("Change Citra's estimate");

		press("Change Citra's estimate");
		expect([field("Hours").value, field("Minutes").value]).toEqual(["2", "30"]);
		type("0", "");
		serverHas(estimate(0, 0));
		press("Save");
		await screen.findByText("0m", { selector: "p" });
		expect(apiMock.saveEstimatePart).toHaveBeenLastCalledWith(7, "CA-10", 2, {
			minutes: 0,
			from: 150,
		});

		press("Change Citra's estimate");
		serverHas(estimate(0, null));
		press("Clear");
		await screen.findByText("0m so far, 1 not estimated");
		expect(apiMock.saveEstimatePart).toHaveBeenLastCalledWith(7, "CA-10", 2, {
			minutes: null,
			from: 0,
		});
		expect(document.activeElement?.textContent).toBe("Set Citra's estimate");
	});

	it.each([
		["", "", "Enter hours or minutes."],
		["1", "60", "Enter whole minutes from 0 to 59."],
		["1.5", "", "Enter whole hours from 0 to 9999."],
		["-1", "", "Enter whole hours from 0 to 9999."],
	])("does not send %j h %j min", async (hours, minutes, message) => {
		render(view());
		await open("Set Citra's estimate");
		type(hours, minutes);
		press("Save");
		expect(screen.getByRole("alert").textContent).toBe(message);
		expect(field("Hours").getAttribute("aria-describedby")).toBe(
			screen.getByRole("alert").id,
		);
		expect(apiMock.saveEstimatePart).not.toHaveBeenCalled();
	});

	it("changes nothing on Cancel", async () => {
		render(view());
		await open("Set Citra's estimate");
		type("2", "");
		press("Cancel");
		expect(screen.queryByLabelText("Hours")).toBeNull();
		expect(document.activeElement?.textContent).toBe("Set Citra's estimate");
		expect(apiMock.saveEstimatePart).not.toHaveBeenCalled();
	});

	it("offers a member only their own time", async () => {
		apiMock.getItemEstimate.mockResolvedValue(
			estimate(0, 60, {
				canManage: false,
				subtasks: [
					{ id: 11, key: "CA-11", title: "Copy", minutes: 5, missing: 0 },
				],
			}),
		);
		render(view());
		await screen.findByRole("button", { name: "Change Budi's estimate" });
		// Neither other people's fields, nor dividing, nor switching (E3.4).
		expect(screen.getAllByRole("button")).toHaveLength(1);
	});

	it("asks for someone when nobody is assigned", async () => {
		apiMock.getItemEstimate.mockResolvedValue(
			estimate(null, null, { people: [], missing: 1 }),
		);
		render(view());
		await screen.findByText("Assign someone to estimate this.");
		screen.getByText("Not estimated");
	});

	it("has no fields for a Task that adds up its Subtasks", async () => {
		apiMock.getItemEstimate.mockResolvedValue(
			estimate(60, 60, {
				source: "subtasks",
				minutes: 30,
				missing: 0,
				canManage: false,
			}),
		);
		render(view());
		await screen.findByText("Adds up its Subtasks.");
		screen.getByText("30m");
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("refuses to replace a change it did not show, then does it on purpose", async () => {
		const { rerender } = render(view());
		await open("Set Citra's estimate");
		type("2", "");
		// A live update arrives while the form is open.
		apiMock.getItemEstimate.mockResolvedValue(estimate(0, 180));
		rerender(view());
		await row("Citra").findByText("3h");
		apiMock.saveEstimatePart.mockRejectedValueOnce(
			new ApiError("Someone else changed it", 409, "estimate_changed"),
		);
		press("Save");
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Someone else changed this estimate to 3h. Save again to replace it.",
		);
		expect(apiMock.saveEstimatePart).toHaveBeenLastCalledWith(7, "CA-10", 2, {
			minutes: 120,
			from: null,
		});
		expect(field("Hours").value).toBe("2");

		serverHas(estimate(0, 120));
		press("Save");
		await screen.findByText("2h", { selector: "p" });
		expect(apiMock.saveEstimatePart).toHaveBeenLastCalledWith(7, "CA-10", 2, {
			minutes: 120,
			from: 180,
		});
	});

	it("says why when the row it saved is gone", async () => {
		render(view());
		await open("Set Citra's estimate");
		type("2", "");
		const alone = estimate(0, null, { missing: 0 });
		alone.people.pop();
		apiMock.getItemEstimate.mockResolvedValue(alone);
		apiMock.saveEstimatePart.mockRejectedValueOnce(
			new ApiError("Citra is not assigned", 400),
		);
		press("Save");
		await waitFor(() => expect(screen.queryByText("Citra")).toBeNull());
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Citra is not assigned",
		);
	});

	it("keeps the text when the server cannot be reached", async () => {
		render(view());
		await open("Set Citra's estimate");
		type("2", "");
		apiMock.saveEstimatePart.mockRejectedValueOnce(new TypeError("offline"));
		press("Save");
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't save the estimate. Check your connection and try again.",
		);
		expect(field("Hours").value).toBe("2");
	});

	it("ends with the server's estimate when answers come in the wrong order", async () => {
		const answers: ((value: ItemEstimate) => void)[] = [];
		render(view());
		await open("Set Citra's estimate");
		type("1", "");
		apiMock.saveEstimatePart.mockImplementation(
			() => new Promise((resolve) => answers.push(resolve)),
		);
		press("Save");
		await open("Change Budi's estimate");
		const budi = within(screen.getByRole("form", { name: "Budi's estimate" }));
		fireEvent.change(budi.getByLabelText("Hours"), { target: { value: "2" } });
		fireEvent.click(budi.getByRole("button", { name: "Save" }));
		apiMock.getItemEstimate.mockResolvedValue(estimate(120, 60));
		await act(async () => answers[1](estimate(120, 60)));
		await act(async () => answers[0](estimate(0, 60)));
		await screen.findByText("3h", { selector: "p" });
	});

	it("ignores a load that started before a save", async () => {
		const { rerender } = render(view());
		await open("Set Citra's estimate");
		type("1", "");
		let late: (value: ItemEstimate) => void = () => {};
		apiMock.getItemEstimate.mockReturnValueOnce(
			new Promise((resolve) => {
				late = resolve;
			}),
		);
		rerender(view());
		serverHas(estimate(0, 60));
		press("Save");
		await screen.findByText("1h", { selector: "p" });
		await act(async () => late(estimate(0, null)));
		screen.getByText("1h", { selector: "p" });
	});

	it("hides when estimates went off, and shows again after a good load", async () => {
		const { rerender } = render(view());
		await screen.findByText("Budi");
		apiMock.getItemEstimate.mockRejectedValueOnce(
			new ApiError("off", 409, "estimates_off"),
		);
		rerender(view());
		await waitFor(() => expect(screen.queryByText("Budi")).toBeNull());
		rerender(view());
		await screen.findByText("Budi");
	});

	it("offers another try when it cannot load", async () => {
		apiMock.getItemEstimate.mockRejectedValueOnce(new TypeError("offline"));
		render(view());
		await screen.findByText("Couldn't load the estimate.");
		press("Try again");
		await screen.findByText("Budi");
	});
});

describe("your own request (E5.5)", () => {
	const asked = (draft: number | null, dueDate: string | null = null) =>
		estimate(null, null, { request: { dueDate, draft } });
	const loads = (next: ItemEstimate) =>
		apiMock.getItemEstimate.mockResolvedValue(next);
	const form = async () => {
		const found = await screen.findByRole("form", {
			name: "Your estimate for CA-10",
		});
		const { getByLabelText, getByRole } = within(found);
		const hours = getByLabelText<HTMLInputElement>("Hours");
		return {
			hours,
			type: (value: string) => fireEvent.change(hours, { target: { value } }),
			send: async (name: string) => {
				const target = getByRole("button", { name });
				target.focus();
				await act(async () => fireEvent.click(target));
			},
		};
	};

	it("shows the deadline and keeps a draft", async () => {
		loads(asked(60, "2026-12-28"));
		render(view());
		const answer = await form();
		screen.getByText("You were asked for your estimate, by 28 Dec.");
		expect(answer.hours.value).toBe("1");
		answer.type("3");
		apiMock.saveEstimateDraft.mockResolvedValue({
			request: { dueDate: "2026-12-28", draft: 180 },
		});
		loads(asked(180, "2026-12-28"));
		await answer.send("Save draft");
		expect(apiMock.saveEstimateDraft).toHaveBeenCalledWith(7, "CA-10", 180);
		expect(answer.hours.value).toBe("3");
		screen.getByText("Not estimated", { selector: "p" });
		expect(onChanged).not.toHaveBeenCalled();
	});

	it("submits the part and leaves the focus in the section", async () => {
		loads(asked(60));
		render(view());
		const answer = await form();
		screen.getByText("You were asked for your estimate.");
		apiMock.saveEstimatePart.mockResolvedValue(estimate(60, null));
		loads(estimate(60, null));
		await answer.send("Submit");
		expect(apiMock.saveEstimatePart).toHaveBeenCalledWith(7, "CA-10", 1, {
			minutes: 60,
			from: null,
		});
		expect(screen.queryByRole("form")).toBeNull();
		expect(onChanged).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { name: "Estimate" }),
		);
	});

	it("tells when someone else answered it", async () => {
		loads(asked(60));
		render(view());
		const answer = await form();
		apiMock.saveEstimatePart.mockRejectedValue(
			new ApiError("Someone else changed this.", 409, "estimate_changed"),
		);
		loads(estimate(30, null));
		await answer.send("Submit");
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Someone else changed this.",
		);
		expect(screen.queryByRole("form")).toBeNull();
	});

	it.each([
		["Submit", apiMock.saveEstimatePart],
		["Save draft", apiMock.saveEstimateDraft],
	])("keeps the typed time when %s is refused (#528)", async (action, save) => {
		loads(asked(60));
		render(view());
		const answer = await form();
		answer.type("3");
		save.mockRejectedValueOnce(new ApiError("Try again.", 409, "tasks_busy"));
		await answer.send(action);
		// One alert: the form does not say it again.
		expect(screen.getByRole("alert").textContent).toBe("Try again.");
		expect(answer.hours.value).toBe("3");

		save.mockResolvedValueOnce(asked(180));
		loads(asked(180));
		await answer.send(action);
		expect(save).toHaveBeenCalledTimes(2);
		expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
		expect(screen.queryByRole("alert")).toBeNull();
	});
});
