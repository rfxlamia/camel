// The detail page, List, Subtask field and create dialog against the real API
// client and prompt host (#476).
import {
	act,
	cleanup,
	fireEvent,
	renderHook,
	screen,
	waitFor,
} from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetCardVersions } from "../../shared/cardVersionRegistry";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import {
	doneEpic,
	doneTask,
	previewOf,
	renderPromptHost,
	serveWorkItems,
	statusOf,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import { TaskSubtasks } from "./TaskSubtasks";
import TrackerCreateModal from "./TrackerCreateModal";
import { applyItemPatch } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";
import type { TrackerDetailData } from "./useTrackerDetailData";
import { useTrackerDetailEditing } from "./useTrackerDetailEditing";

afterEach(() => {
	cleanup();
	resetCardVersions();
	stopServingWorkItems();
});

const started = statusOf("started");
const completed = statusOf("completed");
const parent = { id: 2, key: "CA-2", title: "Dark mode" };
const subtask = (over: Partial<WorkItem> = {}) =>
	makeWorkItem({
		id: 8,
		key: "CA-8",
		title: "Palette",
		source: "board",
		version: 6,
		status: started,
		parent,
		...over,
	});
const lastSubtaskGone = makeWorkItem({
	id: 2,
	key: "CA-2",
	title: "Dark mode",
	source: "board",
	status: started,
	subtasks: { done: 1, total: 1, canceled: 0 },
});
const answer = async (name: string) =>
	act(async () => fireEvent.click(await screen.findByRole("button", { name })));

/** Changes one property as the detail page does. */
function detailPage(item: WorkItem) {
	const showToast = vi.fn();
	const applyItem = vi.fn();
	const { result } = renderHook(() =>
		useTrackerDetailEditing({
			workspaceId: 7,
			showToast,
			refreshTrackerList: vi.fn(),
			data: {
				item,
				itemRef: useRef(item),
				draft: { title: "", description: "", startDate: "", endDate: "" },
				writeStart: () => 0,
				applyItem,
				supersedeLoadsSince: vi.fn(),
				refreshChangelog: vi.fn(),
			} as unknown as TrackerDetailData,
		}),
	);
	return { change: result.current.changeProperty, showToast, applyItem };
}

/** Changes the status as a List row does. */
function listRow(item: WorkItem) {
	const showToast = vi.fn();
	const itemsRef = { current: [item] };
	const setStatus = (status: WorkItem["status"]) =>
		applyItemPatch(
			{
				workspaceId: 7,
				itemsRef,
				recoveryBlockedItemKeysRef: { current: new Set() },
				updateItems: (update) => {
					itemsRef.current = update(itemsRef.current);
				},
				showToast,
				loadData: vi.fn(),
			},
			item.key,
			(current) => ({
				request: { version: current.version, statusId: status.id },
				optimistic: { ...current, status },
				rollback: (latest) => ({ ...latest, status: current.status }),
			}),
			"failed",
		);
	return { setStatus, showToast, itemsRef };
}

const completing = () =>
	serveWorkItems(({ method }) => ({
		body:
			method === "PATCH"
				? subtask({ status: completed, checklist: { done: 1, total: 3 } })
				: lastSubtaskGone,
	}));

describe("completing the last open Subtask with an unchecked checklist", () => {
	it.each([
		[
			"the detail page",
			() => {
				const page = detailPage(subtask());
				return async () => page.change({ statusId: completed.id });
			},
		],
		["List", () => () => listRow(subtask()).setStatus(completed)],
	])("warns and offers to complete the Task from %s", async (_where, open) => {
		completing();
		renderPromptHost();
		await act(open());
		const offer = await screen.findByRole("dialog", { name: "Complete CA-2?" });
		expect(offer.textContent).toContain(
			"CA-8 is done with 2 unchecked checklist items.",
		);
	});
});

describe("a Task with open Subtasks", () => {
	const reason = "2 Subtasks are still open. Complete or cancel them first.";
	const refuse = () =>
		serveWorkItems(() => ({
			status: 409,
			body: { error: reason, code: "open_subtasks" },
		}));

	it("says how many are open on the detail page and in List", async () => {
		refuse();
		const page = detailPage(subtask());
		await act(async () => page.change({ statusId: completed.id }));
		await waitFor(() =>
			expect(page.showToast).toHaveBeenCalledWith(reason, "error"),
		);
		expect(page.applyItem).not.toHaveBeenCalled();

		const row = listRow(subtask());
		await act(() => row.setStatus(completed));
		expect(row.showToast).toHaveBeenCalledWith(reason, "error");
		expect(row.itemsRef.current[0].status).toEqual(started);
	});
});

describe("linking an open Task to a Done Epic", () => {
	const task = (source: "board" | "tracker") =>
		subtask({ parent: null, source });

	it.each([
		"board",
		"tracker",
	] as const)("asks first and links it after a yes: %s item", async (source) => {
		const calls = serveWorkItems(({ body }) =>
			body.reopenAncestors
				? { body: { ...task(source), epicId: 1, version: 7 } }
				: previewOf(doneEpic),
		);
		renderPromptHost();
		const page = detailPage(task(source));
		await act(async () => page.change({ epicId: 1 }));
		await answer("Reopen and continue");
		await waitFor(() => expect(page.applyItem).toHaveBeenCalledOnce());
		expect(calls.map(({ path }) => path)).toEqual(
			Array(2).fill(source === "board" ? "/cards/8" : "/work-items/CA-8"),
		);
		expect(calls[1].body).toEqual({
			epicId: 1,
			version: 6,
			reopenAncestors: [{ id: 1, version: 9 }],
		});
	});

	it("changes nothing after a no", async () => {
		const calls = serveWorkItems(() => previewOf(doneEpic));
		renderPromptHost();
		const page = detailPage(task("board"));
		await act(async () => page.change({ epicId: 1 }));
		await answer("Cancel");
		await waitFor(() =>
			expect(page.showToast).toHaveBeenCalledWith(
				"Nothing was changed.",
				"error",
			),
		);
		expect(calls).toHaveLength(1);
		expect(page.applyItem).not.toHaveBeenCalled();
	});
});

it("puts a List row back when the member does not reopen its Task", async () => {
	const now = subtask({ status: completed, title: "Renamed meanwhile" });
	serveWorkItems(({ method }) =>
		method === "GET" ? { body: now } : previewOf(doneTask, doneEpic),
	);
	renderPromptHost();
	const row = listRow(subtask({ status: completed }));
	await act(async () => {
		void row.setStatus(started);
	});
	await answer("Cancel");
	await waitFor(() => expect(row.itemsRef.current).toEqual([now]));
});

it("keeps a new Subtask's title until the Done Task may reopen", async () => {
	const calls = serveWorkItems(({ method, body }) =>
		method === "GET"
			? { body: { subtasks: [] } }
			: body.reopenAncestors
				? { status: 201, body: subtask() }
				: previewOf(doneTask),
	);
	renderPromptHost(
		<MemoryRouter>
			<TaskSubtasks
				source={{
					workspaceId: 7,
					subscribeCardEvents: () => () => {},
					subscribeTrackerEvents: () => () => {},
					connectionRevision: 0,
				}}
				task={{ id: 2, key: "CA-2" }}
			/>
		</MemoryRouter>,
	);
	const field = screen.getByRole<HTMLInputElement>("textbox", {
		name: "Add a Subtask",
	});
	fireEvent.change(field, { target: { value: "Icons" } });
	fireEvent.submit(field.form!);
	await answer("Cancel");
	expect((await screen.findByRole("alert")).textContent).toBe(
		"Nothing was changed.",
	);
	expect(field.value).toBe("Icons");

	fireEvent.submit(field.form!);
	await answer("Reopen and continue");
	await waitFor(() => expect(field.value).toBe(""));
	expect(calls.filter(({ method }) => method === "POST").at(-1)?.body).toEqual({
		title: "Icons",
		reopenAncestors: [{ id: 2, version: 4 }],
	});
});

it("leaves the create dialog and its text after Escape on the question", async () => {
	const onClose = vi.fn();
	const calls = serveWorkItems(({ method, path, body }) => {
		if (method === "POST")
			return body.reopenAncestors
				? { status: 201, body: subtask() }
				: previewOf(doneEpic);
		return { body: path.includes("members") ? { members: [] } : [] };
	});
	renderPromptHost(
		<TrackerCreateModal
			workspaceId={7}
			statuses={[]}
			priorities={[]}
			onClose={onClose}
			onCreated={vi.fn()}
		/>,
	);
	const title = screen.getByRole<HTMLTextAreaElement>("combobox", {
		name: "Item title",
	});
	fireEvent.change(title, { target: { value: "Palette" } });
	const create = screen.getByRole("button", { name: "Create item" });
	await act(async () => fireEvent.click(create));
	const question = await screen.findByRole("dialog", {
		name: "Reopen completed work?",
	});
	await act(async () => {
		fireEvent.keyDown(question, { key: "Escape" });
	});
	await screen.findByText("Nothing was changed.");
	expect(onClose).not.toHaveBeenCalled();
	expect(title.value).toBe("Palette");

	await act(async () => fireEvent.click(create));
	await answer("Reopen and continue");
	await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
	expect(calls.at(-1)?.body).toMatchObject({
		title: "Palette",
		reopenAncestors: [{ id: 1, version: 9 }],
	});
});
