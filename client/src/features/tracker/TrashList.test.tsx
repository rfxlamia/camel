// #557: what Trash shows and how a restore asks before it writes.
// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
	configureRequestBoundaryForTests,
	resetRequestBoundaryForTests,
} from "../../shared/apiRequest";
import { ToastProvider } from "../../shared/ToastContext";
import { WorkItemPromptHost } from "../../shared/WorkItemPromptHost";
import { TrashList } from "./TrashList";
import type { TrashEntry, TrashedProject } from "./trashTypes";

const entry = (id: number, more: Partial<TrashEntry> = {}): TrashEntry => ({
	kind: "item",
	id,
	key: `CA-${id}`,
	title: `Title ${id}`,
	type: "task",
	deletedAt: "2026-01-05T10:00:00.000Z",
	deletedBy: "Maya",
	group: `g${id}`,
	filesMayBeGone: false,
	...more,
});

type Answer = [number, object];
const restored = (keys: string[], notes: string[] = []): Answer => [
	200,
	{
		restored: keys.map((key, id) => ({ id, key })),
		count: keys.length,
		notes,
	},
];
const preview = (token: string): Answer => [
	409,
	{
		error: "A restore needs a confirmation.",
		code: "restore",
		restore: {
			token,
			item: { key: "CA-1", title: "Title 1", type: "task" },
			groups: [{ title: "Not brought back", rows: ["Phase: Beta"] }],
		},
	},
];

let entries: TrashEntry[] = [];
let projects: TrashedProject[] = [];
let answers: Answer[] = [];
let paged = false;
let listFails = false;
const sent: { url: string; body: object }[] = [];

beforeEach(() => {
	paged = false;
	entries = [entry(1)];
	projects = [];
	answers = [];
	listFails = false;
	sent.length = 0;
	configureRequestBoundaryForTests({
		fetchImpl: (async (url: string, init?: RequestInit) => {
			if (!url.endsWith("/restore")) {
				const params = new URL(url, "http://localhost").searchParams;
				if (params.get("q") === "old")
					return Response.json({ entries: [], projects });
				if (params.get("q") === "CA-")
					return Response.json(
						params.get("offset") === "50"
							? { entries: [entry(51)] }
							: { entries, hasMore: true },
					);
				if (paged)
					return new Response(
						JSON.stringify(
							url.endsWith("?offset=50")
								? { entries: [entry(51, { groupSize: 51 })] }
								: { entries, hasMore: true },
						),
					);
				return listFails
					? new Response("{}", { status: 500 })
					: new Response(JSON.stringify({ entries, projects }));
			}
			sent.push({ url, body: JSON.parse(String(init?.body)) });
			const [status, body] = answers.shift()!;
			return new Response(JSON.stringify(body), { status });
		}) as typeof fetch,
	});
});

afterEach(() => {
	cleanup();
	resetRequestBoundaryForTests();
});

const open = () =>
	render(
		<ToastProvider>
			<WorkItemPromptHost />
			<TrashList workspaceId={7} />
		</ToastProvider>,
	);

const button = (name: string) => screen.findByRole("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));

it("shows who deleted what, and that older files may be gone", async () => {
	entries = [entry(1, { filesMayBeGone: true, deletedBy: null }), entry(2)];
	open();
	const [first, second] = await screen.findAllByRole("listitem");
	within(first!).getByText("Attachments may be gone");
	within(first!).getByText(/^Unknown ·/);
	within(second!).getByText(/^Maya ·/);
	expect(within(second!).queryByText("Attachments may be gone")).toBeNull();
});

it("says when it is empty and can load again after a failure", async () => {
	listFails = true;
	open();
	await screen.findByText("Couldn't load Trash.");
	listFails = false;
	entries = [];
	await press("Try again");
	await screen.findByText("Trash is empty.");
});

it("restores a group after the preview that was confirmed", async () => {
	entries = [entry(1, { group: "g" }), entry(2, { group: "g" })];
	answers = [
		preview("t1"),
		preview("t2"),
		restored(["CA-1", "CA-2"], ["A note"]),
	];
	open();
	await press("Restore all");
	const first = await screen.findByRole("dialog", { name: "Restore CA-1?" });
	within(first).getByText("Phase: Beta");
	entries = [];
	fireEvent.click(within(first).getByRole("button", { name: "Restore" }));
	// A second preview replaced the one the member said yes to.
	await screen.findByText(/changed in the meantime/);
	fireEvent.click(
		within(screen.getByRole("dialog")).getByRole("button", { name: "Restore" }),
	);
	await screen.findByText("2 items were restored.");
	screen.getByText("A note");
	expect(sent.map((s) => s.body)).toEqual([
		{ group: true },
		{ group: true, confirm: "t1" },
		{ group: true, confirm: "t2" },
	]);
	await screen.findByText("Trash is empty.");
	await waitFor(() =>
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { name: "Trash" }),
		),
	);
});

it("writes nothing when the preview is cancelled", async () => {
	answers = [preview("t1")];
	open();
	const restore = await button("Restore CA-1");
	restore.focus();
	fireEvent.click(restore);
	await screen.findByRole("dialog");
	await press("Cancel");
	await screen.findByText("Nothing was changed.");
	expect(sent).toHaveLength(1);
	expect(screen.queryByRole("alert")).toBeNull();
	expect(document.activeElement).toBe(restore);
});

it.each<[Answer, string]>([
	[
		[409, { error: "Restore CA-9 first.", code: "restore_task_first" }],
		"Restore CA-9 first.",
	],
	[
		[409, { error: "Trash changed. Try again.", code: "version_conflict" }],
		"Trash changed. Try again.",
	],
	[[404, { error: "Not found" }], "This is no longer in Trash."],
])("says why nothing was restored: %j", async (answer, line) => {
	answers = [answer];
	open();
	await press("Restore CA-1");
	const alert = await screen.findByRole("alert");
	expect(alert.textContent).toBe(line);
});

const site = (more: Partial<TrashedProject> = {}): TrashedProject => ({
	id: 3,
	name: "Old site",
	icon: null,
	archived: false,
	counts: { epics: 1, tasks: 2, subtasks: 0 },
	deletedAt: "2026-01-05T10:00:00.000Z",
	deletedBy: "Maya",
	...more,
});
const projectRestored = (name: string, notes: string[] = []): Answer => [
	200,
	{ project: { id: 3, name }, count: 3, notes },
];
const taken: Answer = [
	409,
	{
		error: "A project with this name already exists. It may be archived.",
		code: "name_taken",
	},
];

it("shows a deleted project with the work it holds", async () => {
	entries = [];
	projects = [
		site({ archived: true }),
		site({ id: 4, name: "Empty", counts: { epics: 0, tasks: 0, subtasks: 0 } }),
	];
	open();
	const list = await screen.findByRole("list", { name: "Projects" });
	const [first, second] = within(list).getAllByRole("listitem");
	within(first!).getByText("Archived project · 1 Epic and 2 Tasks");
	within(first!).getByText(/^Maya ·/);
	within(second!).getByText("Project");
	expect(screen.queryByText("Trash is empty.")).toBeNull();
});

it("restores a project after the preview that was confirmed", async () => {
	entries = [];
	projects = [site()];
	answers = [
		[
			409,
			{
				error: "A restore needs a confirmation.",
				code: "restore",
				restore: {
					token: "p1",
					item: { key: "", title: "Old site", type: "project" },
					groups: [{ title: "Changes", rows: ["CA-2 is in To do now"] }],
				},
			},
		],
		projectRestored("Old site", ["A note"]),
	];
	open();
	await press("Restore Old site");
	const dialog = await screen.findByRole("dialog", {
		name: "Restore Old site?",
	});
	within(dialog).getByText("CA-2 is in To do now");
	projects = [];
	fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
	await screen.findByText("Old site was restored with 3 items.");
	screen.getByText("A note");
	await screen.findByText("Trash is empty.");
	expect(sent).toEqual([
		{ url: "/api/workspaces/7/trash/projects/3/restore", body: {} },
		{
			url: "/api/workspaces/7/trash/projects/3/restore",
			body: { confirm: "p1" },
		},
	]);
});

it("asks for another name when the old one is taken", async () => {
	projects = [site()];
	answers = [taken, taken, projectRestored("Older site")];
	open();
	await press("Restore Old site");
	const field = await screen.findByRole<HTMLInputElement>("textbox", {
		name: "New name for Old site",
	});
	await waitFor(() => expect(document.activeElement).toBe(field));
	expect(field.value).toBe("Old site");
	const described = () =>
		document.getElementById(field.getAttribute("aria-describedby")!);
	expect(described()?.textContent).toMatch(/already exists/);

	fireEvent.change(field, { target: { value: "  " } });
	fireEvent.submit(field);
	expect(sent).toHaveLength(1);
	fireEvent.change(field, { target: { value: "Other site" } });
	fireEvent.submit(field);
	await waitFor(() => expect(sent).toHaveLength(2));
	// What was typed stays after a refusal, which reads the list again.
	await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
	expect(field.value).toBe("Other site");

	fireEvent.change(field, { target: { value: " Older site " } });
	fireEvent.submit(field);
	await screen.findByText("Older site was restored with 3 items.");
	expect(sent.map((s) => s.body)).toEqual([
		{},
		{ name: "Other site" },
		{ name: "Older site" },
	]);
});

it("says when a project was deleted permanently", async () => {
	projects = [site()];
	const error = "This project was deleted permanently and cannot be restored.";
	answers = [[404, { error }]];
	open();
	await press("Restore Old site");
	expect((await screen.findByRole("alert")).textContent).toBe(error);
});

it("replaces pages and restores a full group from its last visible member", async () => {
	paged = true;
	open();
	await press("Next");
	await screen.findByText("51 items deleted together");
	expect(screen.queryByText("Title 1")).toBeNull();
	await press("Previous");
	await screen.findByText("Title 1");
	await press("Next");
	answers = [restored(["CA-51", "CA-1"])];
	await press("Restore all");
	await screen.findByText("Title 1");
	expect(sent[0]?.url).toContain("/trash/CA-51/restore");
	expect(sent[0]?.body).toMatchObject({ group: true });
});

it("searches across pages and selects without restoring", async () => {
	projects = [site()];
	open();
	const input = screen.getByRole("combobox", { name: "Search Trash" });
	fireEvent.change(input, { target: { value: "old" } });
	await screen.findByRole("option", { name: /Old site/ });
	fireEvent.keyDown(input, { key: "ArrowDown" });
	fireEvent.keyDown(input, { key: "Enter" });
	await button("Restore Old site");
	expect(screen.queryByText("Title 1")).toBeNull();
	fireEvent.change(input, { target: { value: "CA-" } });
	await press("Next");
	fireEvent.click(await screen.findByRole("option", { name: /CA-51/ }));
	await button("Restore CA-51");
	expect(screen.queryByText("Old site")).toBeNull();
	expect(sent).toHaveLength(0);
	fireEvent.keyDown(input, { key: "Escape" });
	await button("Restore Old site");
});

it("drops the selected result when it has already left Trash", async () => {
	answers = [[404, { error: "Not found" }]];
	open();
	await button("Restore CA-1");
	fireEvent.change(screen.getByRole("combobox"), {
		target: { value: "Title" },
	});
	fireEvent.click(await screen.findByRole("option"));
	entries = [];
	await press("Restore CA-1");
	await screen.findByText("This is no longer in Trash.");
	await screen.findByText("Trash is empty.");
	expect(screen.queryByRole("button", { name: "Restore CA-1" })).toBeNull();
});
