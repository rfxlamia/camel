// What deleting a customized project moves (#472), and the member's answer.
import type { MoveColumns } from "../../shared/workItemPrompts";

export type ProjectDeletion = { token: string; columns?: MoveColumns };
export type ProjectDeletionChoices = {
	confirm: string;
	moveColumns: { from: number; to: number }[];
};
