// #472, #564: deleting a project, with its work kept or moved to Trash. Real API
// client and prompt host.
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import {
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import { ProjectDeleteDialog } from "./ProjectDeleteDialog";

const onReload = vi.fn();
const onClose = vi.fn();

afterEach(() => {
	cleanup();
	stopServingWorkItems();
	vi.clearAllMocks();
});

const column = (id: number, title: string, status: string) => ({
	id,
	title,
	status,
});
const columns = (suggested: number | null = null) => ({
	destinations: [column(1, "To do", "To Do"), column(2, "Done", "Done")],
	rows: [{ from: column(11, "Working", "In Progress"), cards: 2, suggested }],
});
const LOSSES = [
	{ title: "Epics", rows: ["CA-1 Theming (2 Tasks)"] },
	{ title: "Dependencies", rows: ["CA-2 Dark mode blocks CA-3 Icons"] },
];
const deletion = (token: string, over: object = {}) => ({
	token,
	archived: false,
	counts: { epics: 1, tasks: 2, subtasks: 3 },
	losses: LOSSES,
	...over,
});

/** Answers each read with the next preview and each deletion with `removed`. */
function serve(
	previews: object[],
	removed: { status?: number; body: unknown } = { status: 204, body: null },
) {
	return serveWorkItems(({ method }) =>
		method === "GET"
			? { body: previews.length > 1 ? previews.shift() : previews[0] }
			: removed,
	);
}

const open = () =>
	renderPromptHost(
		<MemoryRouter initialEntries={["/projects/3"]}>
			<Routes>
				<Route
					path="/projects/3"
					element={
						<ProjectDeleteDialog
							workspaceId={7}
							project={{ id: 3, name: "Old site" }}
							onReload={onReload}
							onClose={onClose}
						/>
					}
				/>
				<Route path="/projects" element={<p>All projects</p>} />
			</Routes>
		</MemoryRouter>,
	);

const button = (name: string) =>
	screen.getByRole<HTMLButtonElement>("button", { name });
const press = (name: string) =>
	act(async () => {
		fireEvent.click(button(name));
	});
const choice = (name: RegExp) =>
	screen.findByRole<HTMLInputElement>("radio", { name });
const chooseTrash = async () => fireEvent.click(await choice(/to Trash/));
const tick = () =>
	screen.getByRole<HTMLInputElement>("checkbox", {
		name: "Yes, move 1 Epic, 2 Tasks and 3 Subtasks to Trash too",
	});

describe("the two choices", () => {
	it("says what the project holds and what its kept Tasks lose", async () => {
		const calls = serve([deletion("t1")]);
		open();
		screen.getByRole("status");
		expect(button("Delete project").disabled).toBe(true);
		expect((await choice(/^Keep/)).checked).toBe(true);
		screen.getByText(/1 Epic, 2 Tasks and 3 Subtasks/);
		const losses = screen.getByRole("region", {
			name: "What the kept Tasks lose",
		});
		within(losses).getByText("CA-1 Theming (2 Tasks)");
		within(losses).getByText("CA-2 Dark mode blocks CA-3 Icons");

		await press("Delete project");
		expect(calls.at(-1)).toMatchObject({
			method: "DELETE",
			path: "/tracker/projects/3",
			body: { work: "keep", confirm: "t1" },
		});
		await screen.findByText("All projects");
		await screen.findByText("Old site is in Trash for 30 days.");
	});

	it("moves the work to Trash only after one more confirmation", async () => {
		const calls = serve([deletion("t1", { columns: columns() })]);
		open();
		await chooseTrash();
		// Neither the losses nor the columns matter when nothing stays.
		expect(screen.queryByRole("region")).toBeNull();
		expect(screen.queryByRole("combobox")).toBeNull();
		expect(button("Move to Trash").disabled).toBe(true);
		fireEvent.click(tick());
		await press("Move to Trash");
		expect(calls.at(-1)?.body).toEqual({ work: "trash", confirm: "t1" });
		await screen.findByText("All projects");
	});

	it("asks for the confirmation again after another choice", async () => {
		serve([deletion("t1")]);
		open();
		await chooseTrash();
		fireEvent.click(tick());
		fireEvent.click(await choice(/^Keep/));
		await chooseTrash();
		expect(tick().checked).toBe(false);
	});

	it("asks nothing when the project is empty", async () => {
		const calls = serve([
			deletion("t1", {
				counts: { epics: 0, tasks: 0, subtasks: 0 },
				losses: [],
			}),
		]);
		open();
		await screen.findByText("It has no Epics or Tasks.");
		expect(screen.queryByRole("radio")).toBeNull();
		await press("Delete project");
		expect(calls.at(-1)?.body).toEqual({ work: "keep", confirm: "t1" });
	});

	it("says why work on an agent board cannot go to Trash", async () => {
		serve([deletion("t1", { trashBlocked: ["CA-2 Dark mode"] })]);
		open();
		expect((await choice(/to Trash/)).disabled).toBe(true);
		screen.getByText(/CA-2 Dark mode/, { selector: "p" });
		expect(screen.queryByText(/Bring the project back first/)).toBeNull();
		cleanup();
		// Nobody can move the work of an archived project.
		serve([
			deletion("t1", { archived: true, trashBlocked: ["CA-2 Dark mode"] }),
		]);
		open();
		await screen.findByText(/Bring the project back first/);
	});

	it("says that the Tasks of an archived project return to the Board", async () => {
		serve([deletion("t1", { archived: true })]);
		open();
		await screen.findByText(/show on the Board and in lists again/);
	});

	it("keeps Tab inside while the button is disabled", async () => {
		serve([deletion("t1")]);
		open();
		await chooseTrash();
		button("Cancel").focus();
		fireEvent.keyDown(button("Cancel"), { key: "Tab" });
		// A browser stops only at the checked radio of a group.
		expect(document.activeElement).toBe(await choice(/to Trash/));
	});

	it("keeps Shift+Tab inside from the chosen option (#604)", async () => {
		serve([deletion("t1")]);
		open();
		await chooseTrash();
		const chosen = await choice(/to Trash/);
		chosen.focus();
		fireEvent.keyDown(chosen, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(button("Cancel"));
	});

	it("takes Tab back when the pressed button loses focus (#604)", async () => {
		serve([deletion("t1")]);
		// The answer does not come during this test.
		vi.spyOn(api, "deleteTrackerProject").mockReturnValueOnce(
			new Promise(() => {}),
		);
		open();
		await choice(/^Keep/);
		button("Delete project").focus();
		await press("Delete project");
		expect(button("Delete project").disabled).toBe(true);
		// The focus is on the disabled button here, and on the page in Chrome.
		fireEvent.keyDown(document.body, { key: "Tab" });
		expect(document.activeElement).toBe(await choice(/^Keep/));
		const drop = () => {
			(document.activeElement as HTMLElement).blur();
			expect(document.activeElement).toBe(document.body);
		};
		drop();
		fireEvent.keyDown(document.body, { key: "Tab" });
		expect(document.activeElement).toBe(await choice(/^Keep/));
		drop();
		fireEvent.keyDown(document.body, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(button("Cancel"));
	});

	it("leaves Tab to the browser on a scrolling part of the dialog", async () => {
		serve([deletion("t1")]);
		open();
		// Firefox stops at any element that scrolls.
		const panel = (await choice(/^Keep/)).closest<HTMLElement>(".max-h-full");
		if (!panel) throw new Error("no panel");
		panel.tabIndex = -1;
		panel.focus();
		expect(document.activeElement).toBe(panel);
		expect(fireEvent.keyDown(panel, { key: "Tab" })).toBe(true);
		expect(document.activeElement).toBe(panel);
	});

	it("leaves Tab to an overlay above the dialog", async () => {
		serve([deletion("t1")]);
		open();
		await choice(/^Keep/);
		const search = document.body.appendChild(document.createElement("input"));
		search.focus();
		expect(fireEvent.keyDown(search, { key: "Tab" })).toBe(true);
		expect(document.activeElement).toBe(search);
		search.remove();
	});
});

describe("a preview that is outdated", () => {
	const stale = {
		status: 409,
		body: { error: "Choose", code: "project_delete" },
	};

	it("is read again and clears the confirmation", async () => {
		serve([deletion("t1"), deletion("t2")], stale);
		open();
		await chooseTrash();
		fireEvent.click(tick());
		await press("Move to Trash");
		expect((await screen.findByRole("alert")).textContent).toContain("changed");
		expect((await choice(/to Trash/)).checked).toBe(true);
		expect(tick().checked).toBe(false);
		expect(screen.queryByText("All projects")).toBeNull();
	});

	it("goes back to keeping the work when Trash is blocked now", async () => {
		serve([deletion("t1"), deletion("t2", { trashBlocked: ["CA-2"] })], stale);
		open();
		await chooseTrash();
		fireEvent.click(tick());
		await press("Move to Trash");
		await screen.findByRole("alert");
		expect((await choice(/^Keep/)).checked).toBe(true);
		button("Delete project");
	});
});

describe("a project with its own columns", () => {
	const select = () =>
		screen.findByRole<HTMLSelectElement>("combobox", { name: "Working (2)" });

	it("needs a column per source column and sends the choices", async () => {
		const calls = serve([deletion("t1", { columns: columns() })]);
		open();
		const field = await select();
		expect(button("Delete project").disabled).toBe(true);
		fireEvent.change(field, { target: { value: "1" } });
		await press("Delete project");
		expect(calls.at(-1)?.body).toEqual({
			work: "keep",
			confirm: "t1",
			moveColumns: [{ from: 11, to: 1 }],
		});
	});

	it("preselects the column the preview suggests", async () => {
		const calls = serve([deletion("t1", { columns: columns(2) })]);
		open();
		expect((await select()).value).toBe("2");
		await press("Delete project");
		expect(calls.at(-1)?.body).toMatchObject({
			moveColumns: [{ from: 11, to: 2 }],
		});
	});

	it("shows why a move is refused and stays open", async () => {
		serve([deletion("t1", { columns: columns(1) })], {
			status: 409,
			body: {
				error: '"To do" holds at most 1 tasks. Nothing was changed.',
				code: "wip_limit_reached",
			},
		});
		open();
		await select();
		await press("Delete project");
		await screen.findByText(/holds at most 1/);
		expect(onClose).not.toHaveBeenCalled();
	});
});

it("closes with the reason when the project cannot be deleted", async () => {
	const error = "End the running sprint before deleting this project.";
	serve([deletion("t1")], {
		status: 409,
		body: { error, code: "sprint_running" },
	});
	open();
	await choice(/^Keep/);
	await press("Delete project");
	await screen.findByText(error);
	await waitFor(() => expect(onReload).toHaveBeenCalled());
	expect(onClose).toHaveBeenCalled();
});
