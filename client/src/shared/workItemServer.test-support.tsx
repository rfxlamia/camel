import { render } from "@testing-library/react";
import {
	configureRequestBoundaryForTests,
	resetRequestBoundaryForTests,
} from "./apiRequest";
import { ToastHost } from "./Toast";
import { ToastProvider } from "./ToastContext";
import { WorkItemPromptHost } from "./WorkItemPromptHost";
import type { ProjectMove } from "./workItemPrompts";

type Call = { method: string; path: string; body: Record<string, unknown> };
type Answer = { status?: number; body: unknown };

/**
 * Answers the real API client. `respond` gets the parsed JSON body, or the
 * parsed `metadata` of a multipart one; the returned list grows per request.
 */
export function serveWorkItems(respond: (call: Call) => Answer): Call[] {
	const calls: Call[] = [];
	configureRequestBoundaryForTests({
		fetchImpl: (async (url: string, init?: RequestInit) => {
			const raw =
				init?.body instanceof FormData
					? init.body.get("metadata")
					: (init?.body ?? "{}");
			const call = {
				method: init?.method ?? "GET",
				path: String(url).replace(/^.*\/workspaces\/7/, ""),
				body: JSON.parse(String(raw)),
			};
			calls.push(call);
			const { status = 200, body } = respond(call);
			return new Response(status === 204 ? null : JSON.stringify(body), {
				status,
			});
		}) as typeof fetch,
	});
	return calls;
}

export const stopServingWorkItems = resetRequestBoundaryForTests;

export const doneTask = {
	id: 2,
	key: "CA-2",
	title: "Dark mode",
	type: "task" as const,
	version: 4,
};
export const doneEpic = {
	id: 1,
	key: "CA-1",
	title: "Theming",
	type: "epic" as const,
	version: 9,
};

export const previewOf = (...ancestors: unknown[]): Answer => ({
	status: 409,
	body: {
		error: "This change also reopens completed work. Confirm it first.",
		code: "completed_ancestors",
		ancestors,
	},
});

export const statusOf = (
	category: "backlog" | "started" | "completed" | "canceled",
	id = category === "completed" ? 5 : 3,
) => ({
	id,
	kind: "status" as const,
	name: category === "completed" ? "Done" : category,
	position: id,
	colour: "x",
	category,
	...(category === "completed" && { slot: "done" as const }),
});

/** The host that every page of the app has. */
export function renderPromptHost(children?: React.ReactNode) {
	return render(
		<ToastProvider>
			{children}
			<WorkItemPromptHost />
			<ToastHost />
		</ToastProvider>,
	);
}

/** What the server answers before CA-8 leaves "Launch" (#478). */
export const moveOf = (over: Partial<ProjectMove> = {}): ProjectMove => ({
	token: "t1",
	task: { key: "CA-8", title: "Dark mode" },
	from: { id: 1, name: "Launch" },
	to: { id: 2, name: "Release" },
	column: { id: 3, name: "In Progress" },
	subtasks: [],
	epic: null,
	phase: null,
	sprint: null,
	dependencies: [],
	projects: [
		{ id: 1, name: "Launch" },
		{ id: 2, name: "Release" },
		{ id: 3, name: "Support" },
	],
	...over,
});
export const moveAnswer = (over?: Partial<ProjectMove>): Answer => ({
	status: 409,
	body: {
		error: "Moving this task out of its project needs a confirmation.",
		code: "project_move",
		move: moveOf(over),
	},
});
