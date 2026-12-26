// What deleting a project does to its work (#564), and the member's answer.
import type { MoveColumns } from "../../shared/workItemPrompts";

export type WorkCounts = { epics: number; tasks: number; subtasks: number };

/** Where the cards of a project's own columns go (#472). */
export type ColumnReturn = { token: string; columns?: MoveColumns };
export type ColumnReturnChoices = {
	confirm: string;
	moveColumns: { from: number; to: number }[];
};

export type ProjectDeletion = ColumnReturn & {
	archived: boolean;
	counts: WorkCounts;
	/** Lost by the Tasks when they stay in the workspace. */
	losses: { title: string; rows: string[] }[];
	/** Work that cannot go to Trash. */
	trashBlocked?: string[];
};
export type ProjectDeletionChoices = {
	work: "keep" | "trash";
	confirm: string;
	moveColumns?: ColumnReturnChoices["moveColumns"];
};

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "1 Epic, 2 Tasks and 3 Subtasks"; empty when there is no work. */
export function workText({ epics, tasks, subtasks }: WorkCounts): string {
	const parts = [
		epics > 0 && counted(epics, "Epic"),
		tasks > 0 && counted(tasks, "Task"),
		subtasks > 0 && counted(subtasks, "Subtask"),
	].filter((part) => part !== false);
	const last = parts.pop();
	return parts.length > 0 ? `${parts.join(", ")} and ${last}` : (last ?? "");
}
