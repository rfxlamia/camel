import type { Column } from "../board";
import type { Workspace } from "../workspaces";

export type NewTaskDestination = "board" | "tracker";

export interface NewTaskTarget {
	workspaceId: number;
	destination: NewTaskDestination;
}

/**
 * Pure default resolution for the My Work New-task dialog.
 * activeWorkspaceId is an input only; it is never read from or written to here.
 */
export function resolveNewTaskDefaults(
	workspaces: ReadonlyArray<Pick<Workspace, "id">>,
	remembered: NewTaskTarget | null,
	activeWorkspaceId: number | null,
): NewTaskTarget | null {
	if (workspaces.length === 0) return null;
	const isMember = (id: number) => workspaces.some((w) => w.id === id);
	if (remembered && isMember(remembered.workspaceId)) {
		return {
			workspaceId: remembered.workspaceId,
			destination: remembered.destination,
		};
	}
	if (activeWorkspaceId !== null && isMember(activeWorkspaceId)) {
		return { workspaceId: activeWorkspaceId, destination: "board" };
	}
	return { workspaceId: workspaces[0].id, destination: "board" };
}

/**
 * First non-done column by position (ties: lower id). WIP-full columns are
 * still eligible. Null means the board is unavailable for new tasks.
 */
export function defaultBoardColumnId(
	columns: ReadonlyArray<Pick<Column, "id" | "position" | "isDone">>,
): number | null {
	let best: (typeof columns)[number] | null = null;
	for (const c of columns) {
		if (c.isDone) continue;
		if (
			best === null ||
			c.position < best.position ||
			(c.position === best.position && c.id < best.id)
		) {
			best = c;
		}
	}
	return best ? best.id : null;
}
