import { api } from "../api";

/** A change of type, parent and placement in one (#556). */
export type ConvertRequest = {
	version: number;
	to: "task" | "subtask" | "epic";
	parentId?: number;
	children?: "promote" | "detach" | "subtasks";
};

export const convertWorkItem = (
	workspaceId: number,
	key: string,
	request: ConvertRequest,
) => api.convertWorkItem(workspaceId, key, request);
