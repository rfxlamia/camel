export type BoardViewMode = "board" | "list" | "timeline";

export const BOARD_VIEW_STORAGE_KEY = "boardViewModeByWorkspace";

function readMap(): Record<string, unknown> {
	try {
		const raw = localStorage.getItem(BOARD_VIEW_STORAGE_KEY);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) return {};
		return parsed as Record<string, unknown>;
	} catch {
		return {};
	}
}

/**
 * A stored view preference as a known mode. The month Calendar view was
 * replaced by Timeline, so a saved "calendar" opens Timeline; anything else
 * unknown opens the Board.
 */
export function normalizeBoardViewMode(value: unknown): BoardViewMode {
	switch (value) {
		case "board":
		case "list":
		case "timeline":
			return value;
		case "calendar":
			return "timeline";
		default:
			return "board";
	}
}

export function readBoardViewMode(workspaceId: number): BoardViewMode {
	try {
		return normalizeBoardViewMode(readMap()[String(workspaceId)]);
	} catch {
		return "board";
	}
}

export function writeBoardViewMode(
	workspaceId: number,
	mode: BoardViewMode,
): void {
	try {
		const map = readMap();
		map[String(workspaceId)] = mode;
		localStorage.setItem(BOARD_VIEW_STORAGE_KEY, JSON.stringify(map));
	} catch {
		// localStorage unavailable — silently ignore
	}
}
