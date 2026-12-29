import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
const showToast = vi.fn();
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 5 } }),
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { makeProject } from "../../shared/trackerFixtures.test-support";
import { EstimatesAsked } from "./EstimatesAsked";
import type { EstimateRequest } from "./trackerEstimateApi";
import type { TrackerProject } from "./trackerTypes";

const copy: EstimateRequest = {
	id: 11,
	key: "CA-11",
	title: "Copy",
	task: { key: "CA-10", title: "Landing page" },
	dueDate: "2026-12-28",
	draft: 90,
	askedBy: "Maya",
};
const images: EstimateRequest = {
	id: 12,
	key: "CA-12",
	title: "Images",
	task: null,
	dueDate: null,
	draft: null,
	askedBy: null,
};
let stored: EstimateRequest[];
const onReload = vi.fn(async () => {});
const project = makeProject({ id: 3, timeEstimatesEnabled: true });

const view = (shown: TrackerProject = project) => (
	<MemoryRouter>
		<main id="main-content" tabIndex={-1}>
			<EstimatesAsked
				workspaceId={7}
				project={shown}
				items={NO_ITEMS}
				onReload={onReload}
			/>
		</main>
	</MemoryRouter>
);
const NO_ITEMS: never[] = [];
const form = async (key: string) => {
	const found = await screen.findByRole("form", {
		name: `Your estimate for ${key}`,
	});
	const { getByLabelText, getByRole, findByRole } = within(found);
	const field = (name: string) => getByLabelText<HTMLInputElement>(name);
	return {
		times: () => [field("Hours").value, field("Minutes").value],
		type: (hours: string, minutes = "") => {
			fireEvent.change(field("Hours"), { target: { value: hours } });
			fireEvent.change(field("Minutes"), { target: { value: minutes } });
		},
		press: (name: string | RegExp) => {
			const button = getByRole("button", { name });
			button.focus();
			fireEvent.click(button);
		},
		alert: async () => (await findByRole("alert")).textContent,
	};
};
const rowsOf = () => screen.queryAllByRole("listitem");
/** Loads again, as after a live event. */
const reloaded = async (rerender: (ui: React.ReactElement) => void) => {
	const calls = apiMock.listEstimateRequests.mock.calls.length;
	await act(async () => rerender(view({ ...project })));
	expect(apiMock.listEstimateRequests).toHaveBeenCalledTimes(calls + 1);
};

beforeEach(() => {
	stored = [copy, images];
	apiMock.listEstimateRequests.mockImplementation(async () => ({
		requests: [...stored],
	}));
});
afterEach(() => {
	cleanup();
	resetApiMock();
	vi.clearAllMocks();
});

it("lists what is asked, with its deadline and draft (E5.5)", async () => {
	render(view());
	await screen.findByRole("region", { name: "Estimates asked of you" });
	const [first, second] = rowsOf();
	expect(first.textContent).toContain(
		"Subtask of CA-10 Landing page · Asked by Maya · By 28 Dec",
	);
	expect(
		within(first).getByRole("link", { name: /Copy/ }).getAttribute("href"),
	).toBe("/?task=CA-11");
	expect((await form("CA-11")).times()).toEqual(["1", "30"]);
	within(first).getByText(/^Draft saved/);
	expect(second.textContent).not.toMatch(/Asked by|By |Subtask/);
	expect((await form("CA-12")).times()).toEqual(["", ""]);
});

it("shows nothing without requests, or while estimates are off", async () => {
	const { rerender } = render(view());
	await form("CA-11");
	await act(async () =>
		rerender(view({ ...project, timeEstimatesEnabled: false })),
	);
	expect(screen.queryByRole("region")).toBeNull();
	expect(apiMock.listEstimateRequests).toHaveBeenCalledTimes(1);
	stored = [];
	await act(async () => rerender(view()));
	expect(screen.queryByRole("region")).toBeNull();
});

it("saves a draft, also from an older list, and forgets it", async () => {
	const { rerender } = render(view());
	const answer = await form("CA-12");
	answer.type("2");
	let send!: (saved: object) => void;
	apiMock.saveEstimateDraft.mockReturnValueOnce(
		new Promise((resolve) => {
			send = resolve;
		}),
	);
	answer.press("Save draft");
	answer.press("Saving…");
	// This load began before the draft was stored.
	let old!: (list: object) => void;
	apiMock.listEstimateRequests.mockReturnValueOnce(
		new Promise((resolve) => {
			old = resolve;
		}),
	);
	await reloaded(rerender);
	stored = [copy, { ...images, draft: 120 }];
	await act(async () => send({ request: { dueDate: null, draft: 120 } }));
	await act(async () => old({ requests: [copy, images] }));
	expect(answer.times()).toEqual(["2", "0"]);
	expect(apiMock.saveEstimateDraft.mock.calls).toEqual([[7, "CA-12", 120]]);
	expect(onReload).not.toHaveBeenCalled();

	answer.type("", "");
	stored = [copy, images];
	apiMock.saveEstimateDraft.mockResolvedValue({
		request: { dueDate: null, draft: null },
	});
	await act(async () => answer.press("Save draft"));
	expect(apiMock.saveEstimateDraft).toHaveBeenLastCalledWith(7, "CA-12", null);
	expect(answer.times()).toEqual(["", ""]);
});

it("keeps typed text through a reload, and follows a new draft otherwise", async () => {
	const { rerender } = render(view());
	const typed = await form("CA-12");
	typed.type("5");
	stored = [
		{ ...copy, draft: 30 },
		{ ...images, draft: 60 },
	];
	await reloaded(rerender);
	expect(typed.times()).toEqual(["5", ""]);
	expect((await form("CA-11")).times()).toEqual(["0", "30"]);
	apiMock.listEstimateRequests.mockRejectedValueOnce(new TypeError("offline"));
	await reloaded(rerender);
	expect(typed.times()).toEqual(["5", ""]);
});

it("submits, takes the row away and keeps the focus on the page", async () => {
	apiMock.saveEstimatePart.mockResolvedValue({});
	render(view());
	const first = await form("CA-11");
	stored = [images];
	await act(async () => {
		first.press("Submit");
		first.press(/^Submit/);
	});
	expect(apiMock.saveEstimatePart.mock.calls).toEqual([
		[7, "CA-11", 5, { minutes: 90, from: null }],
	]);
	expect(rowsOf()).toHaveLength(1);
	expect(onReload).toHaveBeenCalledTimes(1);
	expect(showToast).toHaveBeenCalledWith(
		"Estimate for CA-11 submitted.",
		"success",
	);
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { name: "Estimates asked of you" }),
	);
	const last = await form("CA-12");
	last.type("0");
	stored = [];
	await act(async () => last.press("Submit"));
	expect(apiMock.saveEstimatePart).toHaveBeenLastCalledWith(7, "CA-12", 5, {
		minutes: 0,
		from: null,
	});
	expect(screen.queryByRole("region")).toBeNull();
	expect(document.activeElement).toBe(document.getElementById("main-content"));
});

it("says what is wrong with a time, and that it was not sent", async () => {
	render(view());
	const answer = await form("CA-12");
	answer.press("Submit");
	expect(await answer.alert()).toBe("Enter hours or minutes.");
	answer.type("1", "75");
	answer.press("Save draft");
	expect(await answer.alert()).toBe("Enter whole minutes from 0 to 59.");
	expect(apiMock.saveEstimateDraft).not.toHaveBeenCalled();
	answer.type("1", "5");
	apiMock.saveEstimatePart.mockRejectedValueOnce(new TypeError("offline"));
	answer.press("Submit");
	expect(await answer.alert()).toContain("Couldn't save the estimate.");
	expect(answer.times()).toEqual(["1", "5"]);
});

it("tells when the request is over, and loads the list again", async () => {
	render(view());
	const answer = await form("CA-11");
	stored = [images];
	apiMock.saveEstimatePart.mockRejectedValueOnce(
		new ApiError("Someone else changed this.", 409, "estimate_changed"),
	);
	answer.press("Submit");
	await waitFor(() => expect(rowsOf()).toHaveLength(1));
	expect(showToast).toHaveBeenCalledWith("Someone else changed this.", "error");
	expect(onReload).not.toHaveBeenCalled();
});

it.each([
	["Submit", apiMock.saveEstimatePart],
	["Save draft", apiMock.saveEstimateDraft],
])("keeps the typed time when %s is refused (#528)", async (action, save) => {
	const busy = "Someone else is changing this task. Try again.";
	render(view());
	const answer = await form("CA-12");
	answer.type("3", "15");
	save.mockRejectedValueOnce(new ApiError(busy, 409, "tasks_busy"));
	await act(async () => answer.press(action));
	expect(showToast.mock.calls).toEqual([[busy, "error"]]);
	expect(apiMock.listEstimateRequests).toHaveBeenCalledTimes(2);
	expect(answer.times()).toEqual(["3", "15"]);
	expect(screen.queryByRole("alert")).toBeNull();

	save.mockResolvedValueOnce({ request: { dueDate: null, draft: 195 } });
	await act(async () => answer.press(action));
	expect(save).toHaveBeenCalledTimes(2);
	expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
});
