import type { WorkspaceRole } from "../../types";

const WORKSPACE_NAME_MAX = 100;

export function validateWorkspaceName(
	name: string,
): { valid: false; error: string } | { valid: true; trimmed: string } {
	const trimmed = name.trim();
	if (trimmed === "") return { valid: false, error: "Name is required" };
	if (trimmed.length > WORKSPACE_NAME_MAX) {
		return { valid: false, error: `Max ${WORKSPACE_NAME_MAX} characters` };
	}
	return { valid: true, trimmed };
}

export function validateBoardName(
	name: string,
): { valid: false; error: string } | { valid: true; trimmed: string } {
	const trimmed = name.trim();
	if (trimmed === "") return { valid: false, error: "Name is required" };
	if (trimmed.length > 15) return { valid: false, error: "Max 15 characters" };
	return { valid: true, trimmed };
}

/** Workload in-progress limit per person (#274); mirrors the server rule. */
export const DEFAULT_IN_PROGRESS_LIMIT = 3;
export const MAX_IN_PROGRESS_LIMIT = 999;
const IN_PROGRESS_LIMIT_PATTERN = /^[1-9][0-9]{0,2}$/;

export function validateInProgressLimit(
	input: string,
): { valid: false; error: string } | { valid: true; value: number } {
	const trimmed = input.trim();
	const value = Number(trimmed);
	if (
		!IN_PROGRESS_LIMIT_PATTERN.test(trimmed) ||
		value > MAX_IN_PROGRESS_LIMIT
	) {
		return {
			valid: false,
			error: `Enter a whole number from 1 to ${MAX_IN_PROGRESS_LIMIT}`,
		};
	}
	return { valid: true, value };
}

export function validateUnsavedChanges(
	original: string,
	current: string,
): boolean {
	return original.trim() !== current.trim();
}

export function canEditWorkspaceSettings(role: WorkspaceRole): boolean {
	return role === "owner" || role === "admin";
}

export function getWorkspaceDangerZoneState(input: {
	role: WorkspaceRole;
	memberCount: number;
	isPersonal: boolean;
}): { canDelete: boolean; reason: string | null; resetAppVisible: false } {
	if (input.isPersonal) {
		return {
			canDelete: false,
			reason: "Personal workspaces cannot be deleted",
			resetAppVisible: false,
		};
	}
	if (input.role !== "owner") {
		return { canDelete: false, reason: null, resetAppVisible: false };
	}
	if (input.memberCount > 1) {
		return {
			canDelete: false,
			reason: "Remove all other members before deleting this workspace",
			resetAppVisible: false,
		};
	}
	return { canDelete: true, reason: null, resetAppVisible: false };
}
