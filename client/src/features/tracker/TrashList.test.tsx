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
import type { TrashEntry } from "./trashTypes";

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
let answers: Answer[] = [];
let listFails = false;
const sent: { url: string; body: object }[] = [];

beforeEach(() => {
	entries = [entry(1)];
	answers = [];
	listFails = false;
	sent.length = 0;
	configureRequestBoundaryForTests({
		fetchImpl: (async (url: string, init?: RequestInit) => {
			if (!url.endsWith("/restore")) {
				return listFails
					? new Response("{}", { status: 500 })
					: new Response(JSON.stringify({ entries }));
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
	[[404, { error: "Not found" }], "This item is no longer in Trash."],
])("says why nothing was restored: %j", async (answer, line) => {
	answers = [answer];
	open();
	await press("Restore CA-1");
	const alert = await screen.findByRole("alert");
	expect(alert.textContent).toBe(line);
});
