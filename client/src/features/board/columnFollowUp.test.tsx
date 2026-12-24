// Column settings and deletion against the real API client and prompt host.
import {
	act,
	cleanup,
	fireEvent,
	renderHook,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import {
	renderPromptHost,
	serveWorkItems,
	statusOf,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import type { Card, Column } from "../../types";
import { useBoardPageActions } from "./useBoardPageActions";

afterEach(() => {
	cleanup();
	stopServingWorkItems();
});

const parentOf = (id: number) => ({ id, key: `CA-${id}`, title: "Dark mode" });
const card = (id: number, over: Partial<Card> = {}) =>
	({ id, key: `CA-${id}`, status: statusOf("started"), ...over }) as Card;
const subtask = (id: number, parent = 2) =>
	card(id, { parent: parentOf(parent) });
const columnWith = (over: Partial<Column> = {}) =>
	({
		id: 1,
		title: "Review",
		isDone: false,
		statusRole: "in_progress",
		subtaskCount: 1,
		cards: [],
		...over,
	}) as unknown as Column;
/** What `ColumnSettings` sends for any save of a column. */
const settings = (over = {}) => ({
	title: "Review",
	wipLimit: null,
	policy: "",
	color: null,
	isDone: false,
	...over,
});
const becomesDone = settings({ isDone: true });

type Options = {
	/** The column's Subtasks and Tasks as the Board endpoint has them. */
	cards?: Card[];
	/** Tasks whose other Subtask is still open. */
	busyTasks?: number[];
	write?: { status?: number; body: unknown };
	read?: { status?: number; body: unknown };
};

function page(column: Column, options: Options = {}) {
	const { cards = [subtask(8)], busyTasks = [], write, read } = options;
	const calls = serveWorkItems(({ method, path }) => {
		if (path.startsWith("/board"))
			return read ?? { body: { columns: [{ ...column, cards }] } };
		if (path.startsWith("/work-items/")) {
			const id = Number(path.split("-").at(-1));
			const total = busyTasks.includes(id) ? 2 : 1;
			return {
				body: makeWorkItem({
					...parentOf(id),
					status: statusOf("started"),
					subtasks: { done: 1, total, canceled: 0 },
				}),
			};
		}
		return write ?? { status: method === "DELETE" ? 204 : 200, body: {} };
	});
	const showToast = vi.fn();
	const refresh = vi.fn(async () => {});
	const { result } = renderHook(() =>
		useBoardPageActions({
			activeWorkspaceId: 7,
			board: {
				columns: [column],
				refresh,
				cancelScheduledRefresh: () => {},
			} as never,
			showToast,
		}),
	);
	const settle = (work: () => Promise<unknown>) =>
		act(async () => {
			await work().catch(() => {});
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
	return {
		calls,
		refresh,
		showToast,
		save: (patch: object) =>
			settle(() => result.current.onUpdateColumn(1, patch)),
		remove: () => settle(() => result.current.onDeleteColumn(1)),
		boardReads: () => calls.filter(({ path }) => path.startsWith("/board")),
	};
}

const question = () => screen.queryByRole("dialog")?.textContent ?? null;
const notNow = () =>
	act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "Not now" }));
	});

describe.each([
	[
		"made the Done one",
		(view: ReturnType<typeof page>) => view.save(becomesDone),
	],
	["deleted", (view: ReturnType<typeof page>) => view.remove()],
])("a column that is %s", (_how, change) => {
	it("offers to complete the Task whose last open Subtask was in it", async () => {
		renderPromptHost();
		const view = page(columnWith());
		await change(view);
		expect(question()).toContain("Complete CA-2?");
		expect(view.calls.some(({ path }) => path === "/work-items/CA-2")).toBe(
			true,
		);
		expect(
			view.calls.filter(
				({ method, path }) => method === "PATCH" && path.includes("work-items"),
			),
		).toEqual([]);
	});

	it("asks once per Task, one after the other", async () => {
		renderPromptHost();
		await change(
			page(columnWith(), {
				cards: [subtask(8, 2), subtask(9, 2), subtask(10, 3)],
			}),
		);
		expect(question()).toContain("Complete CA-2?");
		await notNow();
		expect(question()).toContain("Complete CA-3?");
		await notNow();
		expect(question()).toBeNull();
	});

	it.each([
		["another Subtask is open elsewhere", { busyTasks: [2] }],
		[
			"its Subtask was closed already",
			{
				cards: [card(8, { status: statusOf("canceled"), parent: parentOf(2) })],
			},
		],
		[
			"the change is refused",
			{ write: { status: 409, body: { error: "No", code: "epic_done" } } },
		],
		["the Board cannot be read", { read: { status: 500, body: {} } }],
	] satisfies [
		string,
		Options,
	][])("asks nothing when %s", async (_why, options) => {
		renderPromptHost();
		const view = page(columnWith(), options);
		await change(view);
		expect(question()).toBeNull();
		if (!("write" in options))
			expect(view.showToast).not.toHaveBeenCalledWith(
				expect.anything(),
				"error",
			);
	});

	it("reads nothing more for a column without Subtasks", async () => {
		renderPromptHost();
		const view = page(columnWith({ subtaskCount: 0, cards: [card(4)] }));
		await change(view);
		expect(view.boardReads()).toEqual([]);
		expect(question()).toBeNull();
	});

	it("asks even when the Board cannot refresh", async () => {
		renderPromptHost();
		const view = page(columnWith());
		view.refresh.mockRejectedValue(new Error("offline"));
		await change(view);
		expect(question()).toContain("Complete CA-2?");
	});
});

it("reads nothing more for another settings change", async () => {
	renderPromptHost();
	const open = page(columnWith());
	await open.save(settings({ title: "QA", statusRole: "todo" }));
	const done = page(columnWith({ isDone: true }));
	await done.save(settings({ title: "Shipped", isDone: true }));
	expect([...open.boardReads(), ...done.boardReads()]).toEqual([]);
	expect(question()).toBeNull();
});

it("warns once about the checklists of the cards it completes", async () => {
	const withLeft = (id: number, done: number, total: number) =>
		card(id, { checklist: { done, total } });
	renderPromptHost();
	const column = columnWith({
		subtaskCount: 0,
		cards: [
			withLeft(4, 1, 3),
			withLeft(5, 0, 1),
			withLeft(6, 2, 2),
			card(7, {
				status: statusOf("canceled"),
				checklist: { done: 0, total: 9 },
			}),
		],
	});
	await page(column).remove();
	expect(screen.queryByRole("status")).toBeNull();
	await page(column).save(becomesDone);
	expect(screen.getByRole("status").textContent).toBe(
		"2 tasks are done with 3 unchecked checklist items.",
	);
});
