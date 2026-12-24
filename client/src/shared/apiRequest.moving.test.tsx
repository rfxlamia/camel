// #478: the real API client and prompt host, for a change that takes a Task out
// of its project.
import {
	act,
	cleanup,
	fireEvent,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { api } from "../api";
import type { ApiError } from "./apiRequest";
import {
	doneEpic,
	moveAnswer,
	previewOf,
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "./workItemServer.test-support";

afterEach(() => {
	cleanup();
	stopServingWorkItems();
});

const settled = (promise: Promise<unknown>) =>
	promise.then(
		(value) => ({ value }),
		(error: ApiError) => ({ error }),
	);
const send = (body: object = { projectId: 2, title: "New", version: 6 }) =>
	settled(api.updateCard(7, 8, body));
const dialog = (name = "Move CA-8 to Release?") =>
	screen.findByRole("dialog", { name });
const answer = async (name: string) =>
	act(async () => fireEvent.click(await screen.findByRole("button", { name })));
const lines = (list: string) =>
	within(screen.getByRole("list", { name: list }))
		.getAllByRole("listitem")
		.map((row) => row.textContent);

const grouped = {
	subtasks: [
		{ id: 21, key: "CA-21", title: "Palette" },
		{ id: 22, key: "CA-22", title: "Contrast" },
	],
	epic: { id: 1, key: "CA-1", title: "Theming" },
	phase: { id: 4, name: "Build" },
	sprint: { id: 5, name: "Sprint 3" },
	dependencies: [
		{ id: 30, key: "CA-30", title: "Tokens", direction: "blocked_by" as const },
		{
			id: 31,
			key: "CA-31",
			title: "Launch page",
			direction: "blocks" as const,
		},
	],
};

describe("a change that takes a Task out of its project", () => {
	it("shows what comes along and what goes, then sends the same change with the yes", async () => {
		const calls = serveWorkItems(({ body }) =>
			body.confirmMove ? { body: { id: 8 } } : moveAnswer(grouped),
		);
		renderPromptHost();
		const result = send();
		const shown = await dialog();
		expect(shown.textContent).toContain("Dark mode");
		expect(shown.textContent).toContain("Column: In Progress (stays the same)");
		expect(lines("2 Subtasks move with it")).toEqual([
			"CA-21 Palette",
			"CA-22 Contrast",
		]);
		expect(lines("It loses these links to Launch")).toEqual([
			"Epic: CA-1 Theming",
			"Phase: Build",
			"Sprint: Sprint 3",
			"Blocked by: CA-30 Tokens",
			"Blocks: CA-31 Launch page",
		]);
		expect(calls).toHaveLength(1);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Cancel" }),
		);
		await answer("Move task");
		expect(await result).toEqual({ value: { id: 8 } });
		expect(calls.map(({ body }) => body)).toEqual([
			{ projectId: 2, title: "New", version: 6 },
			{ projectId: 2, title: "New", version: 6, confirmMove: "t1" },
		]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("asks also when nothing is lost, and names a Task without a column", async () => {
		serveWorkItems(() =>
			moveAnswer({ column: null, task: { key: null, title: "Dark mode" } }),
		);
		renderPromptHost();
		const result = send();
		const shown = await dialog("Move this task to Release?");
		expect(shown.textContent).toContain("No column (stays the same)");
		expect(shown.textContent).toContain("Nothing else changes.");
		expect(within(shown).queryAllByRole("list")).toEqual([]);
		await answer("Cancel");
		await result;
	});

	it("says when a Task leaves without a new project", async () => {
		serveWorkItems(() => moveAnswer({ to: null }));
		renderPromptHost();
		const result = send({ projectId: null });
		await dialog("Take CA-8 out of Launch?");
		expect(screen.getByRole("button", { name: "Take out" })).toBeTruthy();
		await answer("Cancel");
		await result;
	});

	it("sends nothing more after a no, by button or Escape", async () => {
		const calls = serveWorkItems(() => moveAnswer(grouped));
		renderPromptHost();
		for (const refuse of [
			() => answer("Cancel"),
			async () =>
				act(async () => {
					fireEvent.keyDown(await dialog(), { key: "Escape" });
				}),
		]) {
			calls.length = 0;
			const result = send();
			await dialog();
			await refuse();
			expect(await result).toEqual({
				error: expect.objectContaining({
					message: "Nothing was changed.",
					code: "change_declined",
				}),
			});
			expect(calls).toHaveLength(1);
		}
	});

	it("shows a preview again when it changed since the yes", async () => {
		const calls = serveWorkItems(({ body }) =>
			body.confirmMove === "t2"
				? { body: { id: 8 } }
				: body.confirmMove
					? moveAnswer({ token: "t2", subtasks: grouped.subtasks })
					: moveAnswer(),
		);
		renderPromptHost();
		const result = send();
		expect((await dialog()).textContent).not.toContain("changed in the");
		await answer("Move task");
		expect((await screen.findByRole("alert")).textContent).toContain(
			"This work changed in the meantime",
		);
		expect(lines("2 Subtasks move with it")).toHaveLength(2);
		await answer("Move task");
		expect(await result).toEqual({ value: { id: 8 } });
		expect(calls.map(({ body }) => body.confirmMove)).toEqual([
			undefined,
			"t1",
			"t2",
		]);
	});

	it("asks for the move, then for completed work, and sends both answers", async () => {
		const calls = serveWorkItems(({ body }) =>
			!body.confirmMove
				? moveAnswer()
				: body.reopenAncestors
					? { body: { id: 8 } }
					: previewOf(doneEpic),
		);
		renderPromptHost();
		const result = send({ projectId: 2, epicId: 1 });
		await dialog();
		await answer("Move task");
		expect((await dialog("Reopen completed work?")).textContent).not.toContain(
			"changed in the",
		);
		await answer("Reopen and continue");
		expect(await result).toEqual({ value: { id: 8 } });
		expect(calls.at(-1)?.body).toEqual({
			projectId: 2,
			epicId: 1,
			confirmMove: "t1",
			reopenAncestors: [{ id: 1, version: 9 }],
		});
	});

	it("passes the refusal on when nothing can ask or there is nothing to show", async () => {
		serveWorkItems(() => moveAnswer());
		const code = { error: expect.objectContaining({ code: "project_move" }) };
		expect(await send()).toEqual(code);
		renderPromptHost();
		serveWorkItems(() => ({
			status: 409,
			body: { error: "Confirm it", code: "project_move" },
		}));
		expect(await send()).toEqual(code);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
