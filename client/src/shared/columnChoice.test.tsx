// @vitest-environment jsdom
// #472 (R8): a status change that fits several columns asks which one.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	configureRequestBoundaryForTests,
	createApiRequest,
	refusalMessage,
	resetRequestBoundaryForTests,
} from "./apiRequest";
import { ToastProvider } from "./ToastContext";
import { WorkItemPromptHost } from "./WorkItemPromptHost";

const CHOICE = {
	code: "column_choice",
	error: "More than one column has this status. Choose one.",
	columns: [
		{ id: 11, title: "Working" },
		{ id: 12, title: "Waiting for customer" },
	],
};
const REOPEN = {
	code: "completed_ancestors",
	error: "Reopen first.",
	ancestors: [{ id: 3, key: "A-1", title: "Parent", type: "task", version: 2 }],
};

const answers: object[] = [];
const fetchImpl = vi.fn();
const sent = () =>
	fetchImpl.mock.calls.map(([, init]) => JSON.parse(String(init.body)));

beforeEach(() => {
	answers.length = 0;
	fetchImpl.mockImplementation(async () => {
		const next = answers.shift();
		return new Response(JSON.stringify(next ?? { ok: true }), {
			status: next ? 409 : 200,
		});
	});
	configureRequestBoundaryForTests({ fetchImpl });
});

afterEach(() => {
	cleanup();
	resetRequestBoundaryForTests();
	vi.clearAllMocks();
});

async function change() {
	render(
		<ToastProvider>
			<WorkItemPromptHost />
		</ToastProvider>,
	);
	let result: Promise<unknown> = Promise.resolve();
	await act(async () => {
		result = createApiRequest()("/workspaces/1/work-items/A-2", {
			method: "PATCH",
			body: JSON.stringify({ statusId: 5, version: 4 }),
		}).catch((error: unknown) => error);
		await new Promise((resolve) => setTimeout(resolve));
	});
	return () => result;
}

const click = (name: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("button", { name }));
		await new Promise((resolve) => setTimeout(resolve));
	});

it("lists the columns and sends the chosen one", async () => {
	answers.push(CHOICE);
	const result = await change();
	expect(screen.getByRole("dialog", { name: "Which column?" })).toBeTruthy();
	expect(
		screen.getByRole<HTMLInputElement>("radio", { name: "Working" }).checked,
	).toBe(true);
	fireEvent.click(screen.getByRole("radio", { name: "Waiting for customer" }));
	await click("Move");
	expect(await result()).toEqual({ ok: true });
	expect(sent()[1]).toEqual({ statusId: 5, version: 4, columnId: 12 });
});

it.each([
	["Cancel", () => click("Cancel")],
	[
		"Escape",
		() =>
			act(async () => {
				fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
				await new Promise((resolve) => setTimeout(resolve));
			}),
	],
])("changes nothing on %s", async (_, decline) => {
	answers.push(CHOICE);
	const result = await change();
	await decline();
	expect(refusalMessage(await result())).toBe("Nothing was changed.");
	expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it("keeps the column when completed work has to reopen too", async () => {
	answers.push(CHOICE, REOPEN);
	const result = await change();
	await click("Move");
	await click("Reopen and continue");
	expect(await result()).toEqual({ ok: true });
	expect(sent()[2]).toEqual({
		statusId: 5,
		version: 4,
		columnId: 11,
		reopenAncestors: [{ id: 3, version: 2 }],
	});
});

it("says what happened when nothing can ask", async () => {
	answers.push(CHOICE);
	const request = createApiRequest()("/x", { method: "PATCH", body: "{}" });
	await expect(request).rejects.toMatchObject({ code: "column_choice" });
});
