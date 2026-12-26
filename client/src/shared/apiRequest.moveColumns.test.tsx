// #472 (AC5): the move dialog of a Task: its project, and one column per source
// column when the two workflows differ. Real API client and prompt host.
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
import type { MoveColumns } from "./workItemPrompts";
import {
	moveAnswer,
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
const send = (body: object = { projectId: 2, version: 6 }) =>
	settled(api.updateCard(7, 8, body));

const columns: MoveColumns = {
	destinations: [
		{ id: 51, title: "Inbox", status: "Backlog" },
		{ id: 52, title: "Working", status: "In Progress" },
		{ id: 53, title: "Solved", status: "Done" },
	],
	rows: [
		{
			from: { id: 11, title: "Doing", status: "In Progress" },
			cards: 2,
			suggested: 52,
		},
		{
			from: { id: 12, title: "Waiting", status: "To Do" },
			cards: 1,
			suggested: null,
		},
	],
};

const dialog = (name = "Move CA-8 to Release?") =>
	screen.findByRole("dialog", { name });
const button = (name: string) => screen.getByRole("button", { name });
const press = async (name: string) =>
	act(async () => fireEvent.click(await screen.findByRole("button", { name })));
const select = (name: RegExp) =>
	screen.getByRole<HTMLSelectElement>("combobox", { name });
const choose = (name: RegExp, value: string) =>
	act(async () => {
		fireEvent.change(select(name), { target: { value } });
	});
const bodies = (calls: { body: object }[]) => calls.map(({ body }) => body);

describe("the columns of a move between workflows", () => {
	it("presets the matching column, needs every row and sends the choices", async () => {
		const calls = serveWorkItems(({ body }) =>
			body.confirmMove ? { body: { id: 8 } } : moveAnswer({ columns }),
		);
		renderPromptHost();
		const result = send();
		const shown = await dialog();

		expect(select(/Doing \(2\)/).value).toBe("52");
		expect(select(/Waiting \(1\)/).value).toBe("");
		expect(shown.textContent).not.toContain("stays the same");
		expect(button("Move task")).toHaveProperty("disabled", true);
		await choose(/Waiting/, "53");
		expect(within(shown).getByText("Status changes to Done")).toBeTruthy();
		await press("Move task");

		expect(await result).toEqual({ value: { id: 8 } });
		expect(bodies(calls)[1]).toEqual({
			projectId: 2,
			version: 6,
			confirmMove: "t1",
			moveColumns: [
				{ from: 11, to: 52 },
				{ from: 12, to: 53 },
			],
		});
	});

	it("loads the preview of another project chosen in the dialog", async () => {
		const calls = serveWorkItems(({ body }) => {
			if (body.confirmMove === "seen-3") return { body: { id: 8 } };
			return body.projectId === 3
				? moveAnswer({ to: { id: 3, name: "Support" }, token: "seen-3" })
				: moveAnswer({ columns });
		});
		renderPromptHost();
		const result = send({ projectId: 2, phaseId: 4, epicId: 5, version: 6 });
		await dialog();
		expect(
			within(select(/Project/))
				.getAllByRole("option")
				.map((option) => option.textContent),
		).toEqual(["No project", "Release", "Support"]);

		await choose(/Project/, "3");
		const next = await dialog("Move CA-8 to Support?");
		expect(next.textContent).not.toContain("changed in the meantime");
		expect(document.activeElement).toBe(select(/Project/));
		await press("Move task");

		expect(await result).toEqual({ value: { id: 8 } });
		expect(bodies(calls).slice(1)).toEqual([
			{ projectId: 3, phaseId: null, version: 6, confirmMove: "preview" },
			{ projectId: 3, phaseId: null, version: 6, confirmMove: "seen-3" },
		]);
	});

	it("takes a Task without a project into one", async () => {
		const calls = serveWorkItems(({ body }) =>
			body.confirmMove
				? { body: { id: 8 } }
				: moveAnswer({ from: null, columns }),
		);
		renderPromptHost();
		send();
		await dialog();
		expect(
			within(select(/Project/)).queryByRole("option", { name: "No project" }),
		).toBeNull();
		await press("Cancel");
		expect(calls).toHaveLength(1);
	});

	it("shows the new preview of an outdated one, without old choices", async () => {
		let asked = 0;
		const calls = serveWorkItems(() => {
			asked += 1;
			if (asked === 1) return moveAnswer({ columns });
			if (asked === 2) return moveAnswer({ token: "newer" });
			return { body: { id: 8 } };
		});
		renderPromptHost();
		const result = send();
		await dialog();
		await choose(/Waiting/, "51");
		await press("Move task");
		expect((await dialog()).textContent).toContain("changed in the meantime");
		await press("Move task");

		expect(await result).toEqual({ value: { id: 8 } });
		expect(bodies(calls)[2]).toEqual({
			projectId: 2,
			version: 6,
			confirmMove: "newer",
		});
	});

	it("asks nothing when the server asks nothing", async () => {
		serveWorkItems(() => ({ body: { id: 8 } }));
		renderPromptHost();
		expect(await send()).toEqual({ value: { id: 8 } });
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
