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

const STORAGE_PREFIX = "camel:my-work:new-task-target:";

function storageKey(userId: number): string {
	return `${STORAGE_PREFIX}${userId}`;
}

export function readRememberedNewTaskTarget(
	userId: number,
): NewTaskTarget | null {
	try {
		const raw = localStorage.getItem(storageKey(userId));
		if (raw === null) return null;
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) return null;
		const { workspaceId, destination } = parsed as Record<string, unknown>;
		if (typeof workspaceId !== "number" || !Number.isFinite(workspaceId)) {
			return null;
		}
		if (destination !== "board" && destination !== "tracker") return null;
		return { workspaceId, destination };
	} catch {
		return null;
	}
}

export function writeRememberedNewTaskTarget(
	userId: number,
	value: NewTaskTarget,
): void {
	try {
		localStorage.setItem(storageKey(userId), JSON.stringify(value));
	} catch {
		// Storage unavailable: remembering is best-effort.
	}
}

export function forgetRememberedWorkspace(
	userId: number,
	workspaceId: number,
): void {
	try {
		const current = readRememberedNewTaskTarget(userId);
		if (current && current.workspaceId === workspaceId) {
			localStorage.removeItem(storageKey(userId));
		}
	} catch {
		// Best-effort.
	}
}
