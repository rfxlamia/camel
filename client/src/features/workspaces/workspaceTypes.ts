export type WorkspaceRole = "owner" | "admin" | "member";

export interface Workspace {
	id: number;
	name: string;
	role: WorkspaceRole;
	isPersonal: boolean;
	memberCount: number;
	/** IANA timezone for workspace-local dates; only the workspace list sends it. */
	timezone?: string;
}

export interface WorkspaceMember {
	userId: number;
	username: string;
	displayName: string;
	role: WorkspaceRole;
}

export interface WorkspaceInvite {
	id: number;
	workspaceId: number;
	workspaceName: string;
	role: WorkspaceRole;
}

export interface WorkspaceListResponse {
	workspaces: Workspace[];
	pendingInvites: WorkspaceInvite[];
}

export interface WorkspaceSelectionState {
	activeWorkspaceId: number | null;
	pickerRequired: boolean;
	workspacesReady: boolean;
}

export type SwitchConfirmState =
	| { open: false }
	| { open: true; pendingWorkspaceId: number };

export interface WorkspaceCreateState {
	open: boolean;
	name: string;
	busy: boolean;
	error: string | null;
}

/** Invite row as exposed to owners/admins in GET /workspaces/:id/members. */
export interface WorkspacePendingInvite {
	id: number;
	username: string;
	role: WorkspaceRole;
}

/** Shareable join link as exposed to owners/admins (GET /workspaces/:id/invite-link). */
export interface InviteLink {
	token: string;
	expiresAt: string;
}

/** Reply to GET /invite-links/:token. Unknown, expired, revoked and replaced links look the same. */
export type InviteLinkPreview =
	| { status: "invalid" }
	| {
			status: "valid";
			workspace: { id: number; name: string };
			alreadyMember: boolean;
	  };
