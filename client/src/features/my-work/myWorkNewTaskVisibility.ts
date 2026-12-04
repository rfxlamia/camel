import type { MyWorkViewState } from "./myWorkUtils";

export interface CreatedTaskInfo {
	workspaceId: number;
	source: "board" | "tracker";
	title: string;
	inDoneColumn: boolean;
}

/** True when the current My Work view filters would hide the new task. */
export function isCreatedTaskHiddenByView(
	view: MyWorkViewState,
	created: CreatedTaskInfo,
): boolean {
	if (view.workspaceId !== "" && view.workspaceId !== created.workspaceId) {
		return true;
	}
	if (view.source !== "" && view.source !== created.source) return true;
	const q = view.q.trim().toLowerCase();
	if (q && !created.title.toLowerCase().includes(q)) return true;
	if (view.scope === "active" && created.inDoneColumn) return true;
	return false;
}
