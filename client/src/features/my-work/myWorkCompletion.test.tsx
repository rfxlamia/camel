// Mark done against the real API client and prompt host (#476).
import {
	act,
	cleanup,
	fireEvent,
	renderHook,
	screen,
} from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import { resetMyWorkMutationsForTests } from "../../shared/workItemMutations";
import {
	renderPromptHost,
	serveWorkItems,
	statusOf,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import { item } from "./myWorkTestSupport";
import { useMyWorkDoneAction } from "./useMyWorkDoneAction";

afterEach(() => {
	cleanup();
	stopServingWorkItems();
	resetMyWorkMutationsForTests();
});

const subtask = item(8, "started", {
	workspaceId: 7,
	key: "CA-8",
	canMarkDone: true,
	markDoneReason: null,
	parent: { id: 2, key: "CA-2", title: "Dark mode" },
});
const markDone = () => {
	const { result } = renderHook(() => useMyWorkDoneAction({ item: subtask }));
	return act(async () => result.current.handleClick());
};

it("warns about the checklist and offers to complete the Task", async () => {
	const calls = serveWorkItems(({ method, path }) => {
		if (path.includes("vocabular"))
			return { body: [statusOf("started"), statusOf("completed")] };
		if (path === "/work-items/CA-2")
			return {
				body: makeWorkItem({
					id: 2,
					key: "CA-2",
					version: 4,
					status: statusOf(method === "PATCH" ? "completed" : "started"),
					subtasks: { done: 1, total: 1, canceled: 0 },
				}),
			};
		return {
			body: {
				...subtask,
				status: statusOf("completed"),
				statusCategory: "completed",
				checklist: { done: 0, total: 1 },
			},
		};
	});
	renderPromptHost();
	await markDone();
	const offer = await screen.findByRole("dialog", { name: "Complete CA-2?" });
	expect(offer.textContent).toContain(
		"CA-8 is done with 1 unchecked checklist item.",
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Complete task" })),
	);
	await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
	expect(calls.at(-1)).toEqual({
		method: "PATCH",
		path: "/work-items/CA-2",
		body: { statusId: 5, version: 4 },
	});
});

it("says how many Subtasks are still open", async () => {
	const reason = "2 Subtasks are still open. Complete or cancel them first.";
	serveWorkItems(() => ({
		status: 409,
		body: { error: reason, code: "open_subtasks" },
	}));
	const { result } = renderHook(() => useMyWorkDoneAction({ item: subtask }));
	await act(async () => result.current.handleClick());
	expect(result.current.message).toEqual({ kind: "error", message: reason });
});
