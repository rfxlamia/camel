// #472 (AC13): "Use workspace columns" on a customized project's Board. Real
// API client and prompt host.
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import type { Column } from "../../types";
import { CustomizeColumnsButton } from "./CustomizeColumnsButton";
import { cancelColumnFocus } from "./focusColumnAction";
import { ProjectWorkflowBar } from "./ProjectWorkflowBar";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

const onChanged = vi.fn();

afterEach(() => {
	cleanup();
	stopServingWorkItems();
	onChanged.mockReset();
});

const column = (id: number, title: string, status: string) => ({
	id,
	title,
	status,
});
const preview = (token: string, suggested: number | null = null) => ({
	token,
	columns: {
		destinations: [column(1, "To do", "To Do"), column(2, "Done", "Done")],
		rows: [{ from: column(11, "Working", "In Progress"), cards: 2, suggested }],
	},
});

const own = [{ id: 11, projectId: 3 }] as Column[];
const bar = (project = { id: 3, canManage: true }, columns = own) =>
	renderPromptHost(
		<ProjectWorkflowBar
			project={project}
			columns={columns}
			onChanged={onChanged}
		/>,
	);

const trigger = () =>
	screen.queryByRole("button", { name: "Use workspace columns" });
const open = () => act(async () => fireEvent.click(trigger() as HTMLElement));
const inDialog = () =>
	within(screen.getByRole("dialog", { name: "Use workspace columns?" }));
const confirm = () =>
	inDialog().getByRole<HTMLButtonElement>("button", {
		name: "Use workspace columns",
	});
const press = () => act(async () => fireEvent.click(confirm()));
const choose = async (value: string) => {
	const select = await screen.findByRole("combobox", { name: "Working (2)" });
	await act(async () => {
		fireEvent.change(select, { target: { value } });
	});
};
const gone = () => expect(screen.queryByRole("dialog")).toBeNull();

describe("who is offered the workspace columns", () => {
	it.each([
		["someone who cannot manage", { id: 3, canManage: false }, own],
		[
			"an inheriting project to someone who cannot manage",
			{ id: 3, canManage: false },
			[{ id: 1, projectId: null }] as Column[],
		],
		["columns not loaded", { id: 3, canManage: true }, null as never],
	])("shows nothing for %s", (_why, project, columns) => {
		bar(project, columns);
		expect(trigger()).toBeNull();
	});
});

describe("returning to the workspace columns", () => {
	it("needs a column per source column and sends the choices", async () => {
		const calls = serveWorkItems(({ method }) =>
			method === "GET" ? { body: preview("t1") } : { status: 204, body: null },
		);
		bar();
		await open();
		await screen.findByRole("combobox");
		expect(confirm().disabled).toBe(true);
		await choose("1");
		await press();

		expect(calls.at(-1)).toMatchObject({
			method: "DELETE",
			body: { confirm: "t1", moveColumns: [{ from: 11, to: 1 }] },
		});
		expect(calls.at(-1)?.path).toContain("/tracker/projects/3/workflow");
		expect(onChanged).toHaveBeenCalledOnce();
		gone();
	});

	it("preselects, and reads an outdated preview again", async () => {
		let reads = 0;
		serveWorkItems(({ method }) =>
			method === "GET"
				? { body: preview(`t${++reads}`, 2) }
				: { status: 409, body: { error: "Check", code: "workflow_return" } },
		);
		bar();
		await open();
		const select = await screen.findByRole<HTMLSelectElement>("combobox");
		expect(select.value).toBe("2");
		await press();

		await waitFor(() => expect(reads).toBe(2));
		expect(screen.getByRole("alert").textContent).toContain("changed");
		expect(onChanged).not.toHaveBeenCalled();
	});

	it("closes when someone else has returned the project", async () => {
		serveWorkItems(() => ({
			status: 409,
			body: { error: "Inherits", code: "workflow_inherited" },
		}));
		bar();
		await open();

		await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
		gone();
	});

	it.each([
		[409, '"To do" holds at most 1 tasks.', '"To do" holds at most 1 tasks.'],
		[500, "boom", "Couldn't change the columns."],
	])("says why and stays open on %i", async (status, error, shown) => {
		serveWorkItems(({ method }) =>
			method === "GET"
				? { body: preview("t1", 1) }
				: { status, body: { error, code: "wip_limit_reached" } },
		);
		bar();
		await open();
		await screen.findByRole("combobox");
		await press();

		await waitFor(() => expect(document.body.textContent).toContain(shown));
		expect(confirm().disabled).toBe(false);
		expect(onChanged).not.toHaveBeenCalled();
	});

	it("still asks, and sends the token, when no card moves", async () => {
		const calls = serveWorkItems(({ method }) =>
			method === "GET"
				? { body: { token: "empty" } }
				: { status: 204, body: null },
		);
		bar();
		await open();
		await waitFor(() => expect(confirm().disabled).toBe(false));
		await press();

		expect(calls.at(-1)).toMatchObject({
			body: { confirm: "empty", moveColumns: [] },
		});
	});
});

describe("customizing the columns (AC14)", () => {
	const shared = [{ id: 1, projectId: null }] as Column[];
	const customize = () =>
		act(async () =>
			fireEvent.click(
				screen.getByRole("button", { name: "Customize columns" }),
			),
		);

	it.each([
		["on success", { status: 201, body: { columns: [] } }],
		[
			"when someone else did it",
			{ status: 409, body: { error: "Own", code: "workflow_customized" } },
		],
	])("copies them and reloads the Board %s", async (_when, answer) => {
		const calls = serveWorkItems(() => answer);
		bar(undefined, shared);
		await customize();

		expect(calls).toHaveLength(1);
		expect(calls[0].method).toBe("POST");
		expect(calls[0].path).toContain("/tracker/projects/3/workflow");
		expect(onChanged).toHaveBeenCalledOnce();
	});

	it.each([
		[409, "Try again in a moment.", "Try again in a moment."],
		[500, "boom", "Couldn't change the columns."],
	])("says why and can be pressed again on %i", async (status, error, shown) => {
		serveWorkItems(() => ({ status, body: { error } }));
		bar(undefined, shared);
		await customize();

		expect(document.body.textContent).toContain(shown);
		expect(
			screen.getByRole<HTMLButtonElement>("button", {
				name: "Customize columns",
			}).disabled,
		).toBe(false);
		expect(onChanged).not.toHaveBeenCalled();
	});
});

describe("focus after the columns change", () => {
	const shared = [{ id: 1, projectId: null }] as Column[];
	const project = { id: 3, canManage: true };
	let show: (columns: Column[] | null) => void;

	function Board({
		initial,
		extra,
	}: {
		initial: Column[];
		extra?: React.ReactNode;
	}) {
		const [columns, setColumns] = useState<Column[] | null>(initial);
		show = setColumns;
		return (
			<>
				<ProjectWorkflowBar
					project={project}
					columns={columns}
					onChanged={onChanged}
				/>
				{extra}
			</>
		);
	}
	/** As the Board reloads: no columns first, then the other ones. */
	const reload = (columns: Column[]) => {
		flushSync(() => show(null));
		flushSync(() => show(columns));
	};
	const named = (name: string) => screen.getByRole("button", { name });
	const click = (element: HTMLElement) =>
		act(async () => fireEvent.click(element));
	const focused = () => document.activeElement?.textContent;
	const done = { status: 201, body: { columns: [] } };

	afterEach(() => cancelColumnFocus());

	it("goes to the other button after Customize columns", async () => {
		serveWorkItems(() => done);
		renderPromptHost(<Board initial={shared} />);
		await click(named("Customize columns"));
		await act(async () => reload(own));
		expect(focused()).toBe("Use workspace columns");
	});

	it("also when the Board reloads before the answer", async () => {
		serveWorkItems(() => {
			reload(own);
			return done;
		});
		renderPromptHost(<Board initial={shared} />);
		await click(named("Customize columns"));
		expect(focused()).toBe("Use workspace columns");
	});

	it("goes to the other button from the column settings too", async () => {
		serveWorkItems(() => done);
		renderPromptHost(
			<Board
				initial={shared}
				extra={
					<div data-testid="settings">
						<CustomizeColumnsButton projectId={3} onChanged={onChanged} />
					</div>
				}
			/>,
		);
		await click(
			within(screen.getByTestId("settings")).getByRole("button", {
				name: "Customize columns",
			}),
		);
		await act(async () => reload(own));
		expect(focused()).toBe("Use workspace columns");
	});

	it("goes to Customize columns after the confirmed return", async () => {
		serveWorkItems(({ method }) =>
			method === "GET"
				? { body: preview("t1", 1) }
				: { status: 204, body: null },
		);
		renderPromptHost(<Board initial={own} />);
		await open();
		await screen.findByRole("combobox");
		await press();
		await act(async () => reload(shared));
		expect(focused()).toBe("Customize columns");
	});

	it("goes there too when someone else has returned the project", async () => {
		serveWorkItems(() => ({
			status: 409,
			body: { error: "Inherits", code: "workflow_inherited" },
		}));
		renderPromptHost(<Board initial={own} />);
		await open();
		await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
		await act(async () => reload(shared));
		expect(focused()).toBe("Customize columns");
	});

	it("stays put after a change that failed", async () => {
		serveWorkItems(() => ({ status: 500, body: { error: "boom" } }));
		renderPromptHost(<Board initial={shared} />);
		await click(named("Customize columns"));
		await act(async () => reload(own));
		expect(document.activeElement).toBe(document.body);
	});

	it("stays put when the Board changes on its own", async () => {
		renderPromptHost(<Board initial={shared} />);
		await act(async () => reload(own));
		expect(document.activeElement).toBe(document.body);
	});
});
