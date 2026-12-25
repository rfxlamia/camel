// Questions and warnings about work items that any write can raise (#476).
// `WorkItemPromptHost` shows them; without it nobody is asked.
import type { ShowToast } from "./ToastContext";

export type CompletedAncestor = {
	id: number;
	key: string;
	title: string;
	type: "task" | "epic";
	version: number;
};

export type ColumnCandidate = { id: number; title: string };

type Named = { id: number; name: string };
type TaskRef = { id: number; key: string | null; title: string };

/** What the server says a move out of a project does (#478). */
export type ProjectMove = {
	token: string;
	task: { key: string | null; title: string };
	from: Named;
	/** `null` when the Task only leaves. */
	to: Named | null;
	/** Where the Task stays; `null` without a column. */
	column: Named | null;
	subtasks: TaskRef[];
	epic: TaskRef | null;
	phase: Named | null;
	sprint: Named | null;
	dependencies: (TaskRef & { direction: "blocks" | "blocked_by" })[];
};

/** The same for an Epic, which moves with its Tasks. */
export type EpicMove = {
	token: string;
	epic: { key: string | null; title: string };
	from: Named;
	to: Named;
	tasks: (TaskRef & {
		column: Named | null;
		phase: Named | null;
		sprint: Named | null;
		subtasks: TaskRef[];
	})[];
	/** Links between a moving Task and one that stays. */
	dependencies: {
		task: TaskRef;
		other: TaskRef;
		direction: "blocks" | "blocked_by";
	}[];
};

export type WorkItemPrompt =
	| {
			kind: "column";
			columns: ColumnCandidate[];
			/** The columns changed since the last answer. */
			changed?: boolean;
	  }
	| {
			kind: "reopen";
			/** Nearest first. */
			ancestors: CompletedAncestor[];
			/** These replace the ones the member said yes to. */
			changed: boolean;
	  }
	| {
			kind: "move";
			move: ProjectMove | EpicMove;
			/** This replaces the preview the member said yes to. */
			changed: boolean;
	  }
	| {
			kind: "complete";
			task: { key: string; title: string };
			/** Something else to say about the same write. */
			warning?: string;
	  };

export type PendingPrompt = {
	id: number;
	prompt: WorkItemPrompt;
	/** A column question is answered with the column's id. */
	answer: (yes: boolean | number) => void;
};

let lastId = 0;
let pending: readonly PendingPrompt[] = [];
let toast: ShowToast | null = null;
const listeners = new Set<() => void>();

function setPending(next: readonly PendingPrompt[]): void {
	pending = next;
	for (const listener of listeners) listener();
}

/** The questions still to answer, oldest first. */
export function pendingWorkItemPrompts(): readonly PendingPrompt[] {
	return pending;
}

export function subscribeToWorkItemPrompts(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Resolves to the answer, or null when nothing can show the question. */
export function askWorkItemPrompt(
	prompt: WorkItemPrompt,
): Promise<boolean | number | null> {
	if (!toast) return Promise.resolve(null);
	return new Promise((resolve) => {
		const id = ++lastId;
		const answer = (yes: boolean | number) => {
			setPending(pending.filter((entry) => entry.id !== id));
			resolve(yes);
		};
		setPending([...pending, { id, prompt, answer }]);
	});
}

export const toastWorkItem: ShowToast = (message, type) =>
	toast?.(message, type);

/** Called by the host. Taking it away answers no to what is still open. */
export function hostWorkItemPrompts(showToast: ShowToast): () => void {
	toast = showToast;
	return () => {
		if (toast === showToast) toast = null;
		for (const { answer } of pending) answer(false);
	};
}
