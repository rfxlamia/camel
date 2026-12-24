export const BOARD_SUBTASKS_STORAGE_KEY = "boardShowSubtasksByWorkspace";

function readMap(): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(
			localStorage.getItem(BOARD_SUBTASKS_STORAGE_KEY) ?? "{}",
		);
		return typeof parsed === "object" && parsed !== null
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

/** Off unless this device turned it on for the workspace. */
export function readShowBoardSubtasks(workspaceId: number | null): boolean {
	return workspaceId !== null && readMap()[String(workspaceId)] === true;
}

export function writeShowBoardSubtasks(
	workspaceId: number | null,
	show: boolean,
): void {
	if (workspaceId === null) return;
	try {
		localStorage.setItem(
			BOARD_SUBTASKS_STORAGE_KEY,
			JSON.stringify({ ...readMap(), [String(workspaceId)]: show }),
		);
	} catch {
		// localStorage unavailable: the setting lasts until the page closes.
	}
}
