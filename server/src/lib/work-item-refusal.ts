// The work-item rules that database triggers enforce, as answers to a member.
import { EPIC_DONE_MESSAGE, isEpicDoneError } from "./work-item-epic.js";

export type WorkItemRefusal = { message: string; code: string };

/** For a step that stores nothing in the archived project itself (#564). */
export const PROJECT_ARCHIVED: WorkItemRefusal = {
	message: "This project is archived. Bring it back to change it.",
	code: "project_archived",
};

const TRIGGER_REFUSALS: Record<string, (count: number) => WorkItemRefusal> = {
	cards_live_subtasks: () => ({
		message: "This task has Subtasks. Delete them first.",
		code: "task_has_subtasks",
	}),
	cards_open_subtasks: (count) => ({
		message:
			count === 1
				? "1 Subtask is still open. Complete or cancel it first."
				: `${count} Subtasks are still open. Complete or cancel them first.`,
		code: "open_subtasks",
	}),
	cards_done_task: () => ({
		message: "This Subtask's task is Done. Reopen the task first.",
		code: "task_done",
	}),
	cards_column_workflow: () => ({
		message:
			"That column is not part of this project's workflow. Reload and try again.",
		code: "column_outside_workflow",
	}),
	project_archived: () => PROJECT_ARCHIVED,
};

/** The change opens work under a Done Task or Epic (#476). */
export function refusedByCompletedAncestor(error: unknown): boolean {
	const code = workItemRefusal(error)?.code;
	return code === "epic_done" || code === "task_done";
}

/** Answer it with 409; `null` for every other error. */
export function workItemRefusal(error: unknown): WorkItemRefusal | null {
	if (isEpicDoneError(error)) {
		return { message: EPIC_DONE_MESSAGE, code: "epic_done" };
	}
	const { code, constraint, detail } = (error ?? {}) as Record<string, unknown>;
	if (code !== "23514" || typeof constraint !== "string") return null;
	return TRIGGER_REFUSALS[constraint]?.(Number(detail)) ?? null;
}
