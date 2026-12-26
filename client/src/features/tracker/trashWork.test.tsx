// #557: deleting from the project page asks what happens to the work under it.
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	configureRequestBoundaryForTests,
	resetRequestBoundaryForTests,
} from "../../shared/apiRequest";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import { WorkItemPromptHost } from "../../shared/WorkItemPromptHost";
import type { WorkItem } from "./trackerTypes";
import { TrashButton, TrashProvider } from "./trashContext";

const task = (id: number, more: Partial<WorkItem> = {}) =>
	({
		id,
		key: `CA-${id}`,
		title: `Title CA-${id}`,
		version: 3,
		epicId: null,
		...more,
	}) as WorkItem;

const checkout = task(1);
const epic = { id: 9, key: "CA-9", title: "Big", version: 2 };
const URL_OF = (key: string) => `/api/workspaces/7/work-items/${key}/delete`;

const sent: { url: string; body: Record<string, unknown> }[] = [];
const onDone = vi.fn();
let hasSubtasks = false;
let broken = false;

const reply = (status: number, body: object) =>
	new Response(JSON.stringify(body), { status });

beforeEach(() => {
	sent.length = 0;
	hasSubtasks = false;
	broken = false;
	onDone.mockClear();
	configureRequestBoundaryForTests({
		fetchImpl: (async (url: string, init: RequestInit) => {
			const body = JSON.parse(String(init.body));
			sent.push({ url, body });
			if (broken) return reply(500, { error: "Something broke." });
			const item = { key: "CA-1", title: "Title CA-1", type: "task" };
			if (hasSubtasks && !body.children) {
				return reply(409, {
					error: "Say what happens to the work under it.",
					code: "deletion_choices",
					item,
					counts: { tasks: 0, subtasks: 2 },
					destinations: [
						{ id: 2, key: "CA-2", title: "Title CA-2" },
						{ id: 3, key: "CA-3", title: "Title CA-3" },
					],
				});
			}
			if (hasSubtasks && !body.confirm) {
				return reply(409, {
					error: "A deletion needs a confirmation.",
					code: "deletion",
					deletion: {
						token: "t1",
						item,
						groups: [{ title: "Moves to Trash", rows: ["CA-1 Title CA-1"] }],
					},
				});
			}
			return reply(200, { deleted: { id: 1, key: "CA-1" }, count: 1 });
		}) as typeof fetch,
	});
});

afterEach(() => {
	cleanup();
	resetRequestBoundaryForTests();
});

function Toast() {
	return <p role="status">{useToastState()?.message}</p>;
}

function open(
	target: Parameters<typeof TrashButton>[0],
	tasks: WorkItem[] = [checkout],
) {
	render(
		<ToastProvider>
			<WorkItemPromptHost />
			<TrashProvider workspaceId={7} tasks={tasks} onDone={onDone}>
				<TrashButton {...target} />
			</TrashProvider>
			<Toast />
		</ToastProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: /^Delete/ }));
}

const dialog = (name: string) => screen.findByRole("dialog", { name });
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));

it("shows nothing without a project page", () => {
	render(<TrashButton item={checkout} type="task" />);
	expect(screen.queryByRole("button")).toBeNull();
});

it("deletes work with nothing under it without a question", async () => {
	open({ item: checkout, type: "task" });
	await screen.findByText("CA-1 moved to Trash.");
	expect(sent).toEqual([{ url: URL_OF("CA-1"), body: { version: 3 } }]);
	expect(onDone).toHaveBeenCalled();
});

it("asks where the Subtasks go, then previews", async () => {
	hasSubtasks = true;
	open({ item: checkout, type: "task" });
	const choices = await dialog("Delete CA-1?");
	within(choices).getByText("It has 2 Subtasks. What happens to them?");
	fireEvent.click(
		within(choices).getByRole("radio", { name: "Move them to another Task" }),
	);
	fireEvent.change(within(choices).getByRole("combobox", { name: "Move to" }), {
		target: { value: "3" },
	});
	press("Review changes");
	await screen.findByRole("button", { name: "Move to Trash" });
	press("Move to Trash");
	await screen.findByText("CA-1 moved to Trash.");
	expect(sent.map(({ body }) => body)).toEqual([
		{ version: 3 },
		{ version: 3, children: "move", moveToId: 3 },
		{ version: 3, children: "move", moveToId: 3, confirm: "t1" },
	]);
});

it("writes nothing when the member cancels", async () => {
	hasSubtasks = true;
	open({ item: checkout, type: "task" });
	await dialog("Delete CA-1?");
	press("Cancel");
	await screen.findByText("Nothing was changed.");
	expect(sent).toHaveLength(1);
	expect(onDone).not.toHaveBeenCalled();
});

it("confirms an Epic without Tasks before it asks the server", async () => {
	open({ item: epic, type: "epic" });
	await dialog("Delete CA-9?");
	expect(sent).toEqual([]);
	press("Cancel");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(sent).toEqual([]);
	press("Delete CA-9");
	await dialog("Delete CA-9?");
	press("Move to Trash");
	await screen.findByText("CA-9 moved to Trash.");
	expect(sent).toEqual([{ url: URL_OF("CA-9"), body: { version: 2 } }]);
});

it("reloads after a failure, since the page may be behind", async () => {
	broken = true;
	open({ item: checkout, type: "task" });
	await screen.findByText("Something broke.");
	expect(onDone).toHaveBeenCalled();
});
