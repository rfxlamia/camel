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
import { ConvertButton, ConvertProvider } from "./convertContext";
import type { WorkItem } from "./trackerTypes";
import { TrashButton } from "./trashContext";

type Props = Partial<WorkItem> & { key: string };
const task = (id: number, { key, ...more }: Props) =>
	({
		id,
		key,
		title: `Title ${key}`,
		version: 3,
		parent: null,
		epicId: null,
		subtasks: { done: 0, total: 0, canceled: 0 },
		...more,
	}) as WorkItem;

const checkout = task(1, { key: "CA-1" });
const payment = task(2, { key: "CA-2" });
const part = task(3, {
	key: "CA-3",
	parent: { id: 1, key: "CA-1", title: "Title CA-1" },
});
const epic = { id: 9, key: "CA-9", title: "Big", version: 2 };

const sent: { url: string; body: Record<string, unknown> }[] = [];
const onDone = vi.fn();

const reply = (status: number, body: object) =>
	new Response(JSON.stringify(body), { status });

beforeEach(() => {
	sent.length = 0;
	onDone.mockClear();
	configureRequestBoundaryForTests({
		fetchImpl: (async (url: string, init: RequestInit) => {
			const body = JSON.parse(String(init.body));
			sent.push({ url, body });
			return body.confirm
				? reply(200, { converted: { key: "CA-1" } })
				: reply(409, {
						error: "A conversion needs a confirmation.",
						code: "conversion",
						conversion: {
							token: "t1",
							item: {
								key: "CA-1",
								title: "Title CA-1",
								from: "task",
								to: body.to,
							},
							groups: [{ title: "It loses", rows: ["Sprint: Sprint 1"] }],
						},
					});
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

function open(item: Parameters<typeof ConvertButton>[0], tasks: WorkItem[]) {
	render(
		<ToastProvider>
			<WorkItemPromptHost />
			<ConvertProvider workspaceId={7} tasks={tasks} onDone={onDone}>
				<ConvertButton {...item} />
			</ConvertProvider>
			<Toast />
		</ToastProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: /^Convert/ }));
}

const dialog = (name: string) => screen.findByRole("dialog", { name });
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));

it("offers to delete wherever it offers to convert", () => {
	render(
		<ToastProvider>
			<ConvertProvider workspaceId={7} tasks={[checkout]} onDone={onDone}>
				<TrashButton item={checkout} type="task" />
			</ConvertProvider>
		</ToastProvider>,
	);
	screen.getByRole("button", { name: "Delete CA-1" });
});

it("shows nothing without a project page", () => {
	render(<ConvertButton item={checkout} type="task" />);
	expect(screen.queryByRole("button")).toBeNull();
});

it("turns a Task into a Subtask after the preview, and a Cancel writes nothing", async () => {
	open({ item: checkout, type: "task" }, [checkout, payment]);
	await dialog("Convert CA-1");
	// Itself is no parent for it.
	const parents = screen.getByRole("combobox", { name: "Parent Task" });
	expect(
		within(parents)
			.getAllByRole("option")
			.map((o) => o.textContent),
	).toEqual(["CA-2 Title CA-2"]);
	press("Review changes");
	const preview = await dialog("Convert CA-1 to a Subtask?");
	within(preview).getByText("Sprint: Sprint 1");
	press("Cancel");
	await screen.findByText("Nothing was changed.");
	expect(sent).toEqual([
		{
			url: "/api/workspaces/7/work-items/CA-1/convert",
			body: { version: 3, to: "subtask", parentId: 2, children: "promote" },
		},
	]);
	expect(onDone).not.toHaveBeenCalled();
});

it("sends the token of the preview that was confirmed", async () => {
	open({ item: checkout, type: "task" }, [checkout, payment]);
	await dialog("Convert CA-1");
	fireEvent.click(screen.getByRole("radio", { name: "An Epic" }));
	press("Review changes");
	await dialog("Convert CA-1 to an Epic?");
	press("Convert");
	await waitFor(() => expect(onDone).toHaveBeenCalled());
	expect(sent[1].body).toEqual({ version: 3, to: "epic", confirm: "t1" });
});

it("offers a Subtask only to become a Task", async () => {
	open({ item: part, type: "subtask" }, [checkout]);
	await dialog("Convert CA-1 to a Task?");
	expect(screen.queryByRole("radio")).toBeNull();
	expect(sent[0].body).toEqual({ version: 3, to: "task" });
});

it("asks what happens to the Tasks of an Epic, and offers no Subtask", async () => {
	open({ item: epic, type: "epic" }, [task(4, { key: "CA-4", epicId: 9 })]);
	await dialog("Convert CA-9");
	expect(screen.queryByRole("combobox")).toBeNull();
	fireEvent.click(
		screen.getByRole("radio", { name: "They become its Subtasks" }),
	);
	press("Review changes");
	await dialog("Convert CA-1 to a Task?");
	expect(sent[0].body).toEqual({
		version: 2,
		to: "task",
		children: "subtasks",
	});
});

it("asks to reopen completed work after the preview, and sends both yeses", async () => {
	configureRequestBoundaryForTests({
		fetchImpl: (async (_url: string, init: RequestInit) => {
			const body = JSON.parse(String(init.body));
			sent.push({ url: "", body });
			if (!body.confirm)
				return reply(409, {
					code: "conversion",
					conversion: {
						token: "t1",
						item: { key: "CA-1", title: "One", from: "task", to: "epic" },
						groups: [],
					},
				});
			return body.reopenAncestors
				? reply(200, { converted: { key: "CA-1" } })
				: reply(409, {
						code: "completed_ancestors",
						ancestors: [
							{ id: 5, key: "CA-5", title: "Old", type: "task", version: 4 },
						],
					});
		}) as typeof fetch,
	});
	open({ item: checkout, type: "task" }, [checkout]);
	await dialog("Convert CA-1");
	press("Review changes");
	await dialog("Convert CA-1 to an Epic?");
	press("Convert");
	await dialog("Reopen completed work?");
	press("Reopen and continue");
	await waitFor(() => expect(onDone).toHaveBeenCalled());
	expect(sent[2].body).toMatchObject({
		confirm: "t1",
		reopenAncestors: [{ id: 5, version: 4 }],
	});
});
