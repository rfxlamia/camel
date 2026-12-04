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
