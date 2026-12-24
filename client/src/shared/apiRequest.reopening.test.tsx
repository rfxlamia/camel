import {
	act,
	cleanup,
	fireEvent,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { api } from "../api";
import { ApiError } from "./apiRequest";
import {
	doneEpic,
	doneTask,
	previewOf,
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "./workItemServer.test-support";

afterEach(() => {
	cleanup();
	stopServingWorkItems();
});

const answer = async (name: string) =>
	act(async () => fireEvent.click(await screen.findByRole("button", { name })));
const dialog = () =>
	screen.findByRole("dialog", { name: "Reopen completed work?" });
const settled = (promise: Promise<unknown>) =>
	promise.then(
		(value) => ({ value }),
		(error: ApiError) => ({ error }),
	);

describe("a change that would open work under completed ancestors", () => {
	it("shows every ancestor, then sends the same change with their versions", async () => {
		const calls = serveWorkItems(({ body }) =>
			body.reopenAncestors
				? { body: { key: "CA-8" } }
				: previewOf(doneTask, doneEpic),
		);
		renderPromptHost();
		const result = settled(
			api.updateWorkItem(7, "CA-8", { statusId: 3, version: 6 }),
		);
		const rows = within(await dialog()).getAllByRole("listitem");
		expect(rows.map((row) => row.textContent)).toEqual([
			"Task CA-2 Dark mode",
			"Epic CA-1 Theming",
		]);
		expect(calls).toHaveLength(1);
		await answer("Reopen and continue");
		expect(await result).toEqual({ value: { key: "CA-8" } });
		expect(calls[1]).toEqual({
			method: "PATCH",
			path: "/work-items/CA-8",
			body: {
				statusId: 3,
				version: 6,
				reopenAncestors: [
					{ id: 2, version: 4 },
					{ id: 1, version: 9 },
				],
			},
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("sends nothing more after a no, by button or Escape", async () => {
		const calls = serveWorkItems(() => previewOf(doneEpic));
		renderPromptHost();
		for (const refuse of [
			async () => {
				await answer("Cancel");
			},
			async () => {
				fireEvent.keyDown(await dialog(), { key: "Escape" });
			},
		]) {
			calls.length = 0;
			const result = settled(
				api.updateWorkItem(7, "CA-8", { statusId: 3, version: 6 }),
			);
			await dialog();
			await act(refuse);
			expect(await result).toEqual({
				error: expect.objectContaining({
					message: "Nothing was changed.",
					code: "change_declined",
					status: 409,
				}),
			});
			expect(calls).toHaveLength(1);
		}
	});

	it("shows the new list when an ancestor changed since the preview", async () => {
		const renamed = { ...doneTask, title: "Dark theme", version: 5 };
		const calls = serveWorkItems(({ body }) => {
			const [first] = (body.reopenAncestors ?? []) as { version: number }[];
			if (!first) return previewOf(doneTask);
			return first.version === 5
				? { body: { key: "CA-8" } }
				: previewOf(renamed);
		});
		renderPromptHost();
		const result = settled(
			api.moveCard(7, 8, { toColumnId: 1, index: 0, version: 6 }),
		);
		expect((await dialog()).textContent).not.toContain("changed");
		await answer("Reopen and continue");
		expect((await screen.findByRole("alert")).textContent).toContain(
			"This work changed in the meantime",
		);
		expect(screen.getByRole("listitem").textContent).toBe(
			"Task CA-2 Dark theme",
		);
		await answer("Reopen and continue");
		expect(await result).toEqual({ value: { key: "CA-8" } });
		expect(calls.map(({ body }) => body.reopenAncestors)).toEqual([
			undefined,
			[{ id: 2, version: 4 }],
			[{ id: 2, version: 5 }],
		]);
	});

	it("keeps the fields and files of a multipart create", async () => {
		const calls = serveWorkItems(({ body }) =>
			body.reopenAncestors ? { body: { id: 9 } } : previewOf(doneEpic),
		);
		renderPromptHost();
		const file = new File(["x"], "a.webp", { type: "image/webp" });
		const result = settled(
			api.createCard(7, {
				title: "Palette",
				epicId: 1,
				attachments: [{ thumbnail: file, original: file }],
			} as Parameters<typeof api.createCard>[1]),
		);
		await dialog();
		await answer("Reopen and continue");
		expect(await result).toEqual({ value: { id: 9 } });
		expect(calls[1].body).toMatchObject({
			title: "Palette",
			epicId: 1,
			reopenAncestors: [{ id: 1, version: 9 }],
		});
	});

	it("leaves other refusals to the caller, before and after a yes", async () => {
		const full = {
			status: 409,
			body: {
				error: "CA-2 cannot be reopened: its column is at the WIP limit.",
				code: "wip_limit_reached",
			},
		};
		serveWorkItems(({ body }) =>
			body.reopenAncestors ? full : previewOf(doneTask),
		);
		renderPromptHost();
		const result = settled(api.createSubtask(7, "CA-2", { title: "Icons" }));
		await dialog();
		await answer("Reopen and continue");
		expect(await result).toEqual({
			error: expect.objectContaining({ message: full.body.error }),
		});

		serveWorkItems(() => full);
		expect(
			await settled(api.createSubtask(7, "CA-2", { title: "Icons" })),
		).toEqual({
			error: expect.objectContaining({ code: "wip_limit_reached" }),
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("passes the refusal on when nothing can ask", async () => {
		serveWorkItems(() => previewOf(doneTask));
		const outcome = await settled(
			api.updateWorkItem(7, "CA-8", { statusId: 3, version: 6 }),
		);
		expect(outcome).toEqual({
			error: expect.objectContaining({ code: "completed_ancestors" }),
		});
		expect((outcome as { error: ApiError }).error).toBeInstanceOf(ApiError);
	});

	it("asks one question at a time and answers no when the page goes", async () => {
		serveWorkItems(({ path }) =>
			previewOf(path.endsWith("CA-8") ? doneTask : doneEpic),
		);
		const { unmount } = renderPromptHost();
		const change = { statusId: 3, version: 1 };
		const first = settled(api.updateWorkItem(7, "CA-8", change));
		const second = settled(api.updateWorkItem(7, "CA-9", change));
		expect((await dialog()).textContent).toContain("Dark mode");
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		await answer("Cancel");
		await first;
		expect((await dialog()).textContent).toContain("Theming");
		unmount();
		expect(await second).toEqual({
			error: expect.objectContaining({ code: "change_declined" }),
		});
	});

	it("starts on Cancel, gives the focus back and keeps its keys", async () => {
		serveWorkItems(() => previewOf(doneTask));
		renderPromptHost(<button type="button">Status</button>);
		const opener = screen.getByRole("button", { name: "Status" });
		opener.focus();
		const keys: string[] = [];
		const listen = (event: KeyboardEvent) => keys.push(event.key);
		document.addEventListener("keydown", listen);
		const result = settled(
			api.updateWorkItem(7, "CA-8", { statusId: 3, version: 6 }),
		);
		await dialog();
		const cancel = screen.getByRole("button", { name: "Cancel" });
		expect(document.activeElement).toBe(cancel);
		fireEvent.keyDown(cancel, { key: "Tab" });
		await act(async () => {
			fireEvent.keyDown(cancel, { key: "Escape" });
		});
		await result;
		document.removeEventListener("keydown", listen);
		expect(keys).toEqual([]);
		expect(document.activeElement).toBe(opener);
	});
});
