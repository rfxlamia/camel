import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeWorkItem } from "./trackerFixtures.test-support";
import {
	type FollowedItem,
	subscribeToOfferedCompletions,
} from "./workItemFollowUp";
import { followUpWorkItem } from "./workItemMutations";
import {
	renderPromptHost,
	serveWorkItems,
	statusOf,
	stopServingWorkItems,
} from "./workItemServer.test-support";

afterEach(() => {
	cleanup();
	stopServingWorkItems();
});

const parent = { id: 2, key: "CA-2", title: "Dark mode" };
const open: FollowedItem = { key: "CA-8", status: statusOf("started"), parent };
const done: FollowedItem = { ...open, status: statusOf("completed") };
const canceled: FollowedItem = { ...open, status: statusOf("canceled") };
const task = (over = {}) =>
	makeWorkItem({
		id: 2,
		key: "CA-2",
		title: "Dark mode",
		source: "board",
		version: 4,
		status: statusOf("started"),
		subtasks: { done: 1, total: 1, canceled: 1 },
		...over,
	});

/** `reads` answers each read of the Task in turn; the last one repeats. */
function serve(
	reads: unknown[],
	write: () => { status?: number; body: unknown },
) {
	let read = 0;
	return serveWorkItems(({ method, path }) => {
		if (method === "PATCH") return write();
		if (path.includes("vocabular"))
			return { body: [statusOf("started"), statusOf("completed")] };
		const body = reads[Math.min(read++, reads.length - 1)];
		return body ? { body } : { status: 500, body: { error: "no" } };
	});
}
const stored = () => ({ body: task({ status: statusOf("completed") }) });
const follow = (before: FollowedItem, after: FollowedItem | null) =>
	act(async () => {
		followUpWorkItem(7, before, after);
		await new Promise((resolve) => setTimeout(resolve, 20));
	});
const press = (name: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("button", { name }));
		await new Promise((resolve) => setTimeout(resolve, 20));
	});
const writes = (calls: ReturnType<typeof serve>) =>
	calls.filter(({ method }) => method === "PATCH");
const toast = () => screen.queryByRole("status")?.textContent ?? null;

describe("after the last open Subtask closes", () => {
	it.each([
		["completed", done],
		["canceled", canceled],
		["deleted", null],
	])("offers to complete its Task: %s", async (_how, after) => {
		const calls = serve([task()], stored);
		const completed = vi.fn();
		const stop = subscribeToOfferedCompletions(completed);
		renderPromptHost();
		await follow(open, after);
		expect(
			screen.getByRole("dialog", { name: "Complete CA-2?" }).textContent,
		).toContain("Dark mode");
		expect(writes(calls)).toEqual([]);
		await press("Complete task");
		expect(writes(calls)).toEqual([
			{
				method: "PATCH",
				path: "/work-items/CA-2",
				body: { statusId: 5, version: 4 },
			},
		]);
		expect(completed).toHaveBeenCalledOnce();
		stop();
	});

	it("completes nothing after a no", async () => {
		const calls = serve([task()], stored);
		renderPromptHost();
		await follow(open, done);
		await press("Not now");
		expect(writes(calls)).toEqual([]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it.each([
		[
			"another one is open",
			open,
			done,
			task({ subtasks: { done: 1, total: 2, canceled: 0 } }),
		],
		["the Task is Done", open, done, task({ status: statusOf("completed") })],
		[
			"the Task is canceled",
			open,
			done,
			task({ status: statusOf("canceled") }),
		],
		["the Task cannot be read", open, done, null],
		["it was closed before", canceled, done, task()],
		["it is still open", open, open, task()],
		[
			"it is a Task",
			{ ...open, parent: null },
			{ ...done, parent: null },
			task(),
		],
	])("offers nothing when %s", async (_why, before, after, read) => {
		serve([read], stored);
		renderPromptHost();
		await follow(before, after);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(toast()).toBeNull();
	});

	it("reads the Task again after the yes, for its version and Subtasks", async () => {
		const calls = serve([task(), task({ version: 6 })], stored);
		renderPromptHost();
		await follow(open, done);
		await press("Complete task");
		expect(writes(calls)[0].body.version).toBe(6);

		cleanup();
		const later = serve(
			[task(), task({ subtasks: { done: 1, total: 2, canceled: 0 } })],
			stored,
		);
		renderPromptHost();
		await follow(open, done);
		await press("Complete task");
		expect(writes(later)).toEqual([]);
		expect(toast()).toBe(
			"CA-2 changed in the meantime, so it was not completed.",
		);
	});

	it("says why the Task was refused", async () => {
		const reason = "1 Subtask is still open. Complete or cancel it first.";
		serve([task()], () => ({
			status: 409,
			body: { error: reason, code: "open_subtasks" },
		}));
		renderPromptHost();
		await follow(open, done);
		await press("Complete task");
		expect(toast()).toBe(reason);
	});

	it("asks once when two Subtasks close together", async () => {
		serve([task()], stored);
		renderPromptHost();
		await act(async () => {
			followUpWorkItem(7, open, done);
			followUpWorkItem(7, { ...open, key: "CA-9" }, { ...done, key: "CA-9" });
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
		await press("Not now");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("offers when the last Subtask closes while an older read is on its way", async () => {
		const stillOpen = task({ subtasks: { done: 0, total: 1, canceled: 0 } });
		const calls = serve([stillOpen, task()], stored);
		renderPromptHost();
		await act(async () => {
			followUpWorkItem(7, open, done);
			for (const key of ["CA-9", "CA-10"])
				followUpWorkItem(7, { ...open, key }, { ...done, key });
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
		expect(calls).toHaveLength(2);
		await press("Not now");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("warns about the Task's own checklist after the yes", async () => {
		serve([task()], () => ({
			body: task({
				status: statusOf("completed"),
				checklist: { done: 0, total: 1 },
			}),
		}));
		renderPromptHost();
		await follow(open, done);
		await press("Complete task");
		expect(toast()).toBe("CA-2 is done with 1 unchecked checklist item.");
	});
});

describe("completing an item with unchecked checklist items", () => {
	const left = { ...done, parent: null, checklist: { done: 1, total: 3 } };

	it("warns with the number left", async () => {
		renderPromptHost();
		await follow({ ...open, parent: null }, left);
		expect(toast()).toBe("CA-8 is done with 2 unchecked checklist items.");
	});

	it.each([
		["all are checked", { ...left, checklist: { done: 3, total: 3 } }, open],
		["there is no checklist", { ...left, checklist: undefined }, open],
		["it is canceled", { ...left, status: statusOf("canceled") }, open],
		["it was Done already", left, done],
	])("says nothing when %s", async (_why, after, before) => {
		renderPromptHost();
		await follow({ ...before, parent: null }, after);
		expect(toast()).toBeNull();
	});

	it("puts the warning in the offer of the same completion", async () => {
		serve([task()], stored);
		renderPromptHost();
		await follow(open, { ...left, parent });
		expect(screen.getByRole("dialog").textContent).toContain(
			"CA-8 is done with 2 unchecked checklist items.",
		);
		expect(toast()).toBeNull();
	});
});
