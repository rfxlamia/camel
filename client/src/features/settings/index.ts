import { createSettingsApi } from "./settingsApi";

export { AvatarSection } from "./AvatarSection";
export { default as ChangePasswordSection } from "./ChangePasswordSection";
export { DangerZoneSection } from "./DangerZoneSection";
export { GithubSyncSection } from "./GithubSyncSection";
export { InviteMemberSection } from "./InviteMemberSection";
export { default as LeaveWorkspaceSection } from "./LeaveWorkspaceSection";
// Load transport factories before UI re-exports, which can import the facade.
export { default as LogoCropper } from "./LogoCropper";
export {
	default as ManageMembersSection,
	type ManageMembersSectionProps,
} from "./ManageMembersSection";
export { PasswordSettings } from "./PasswordSettings";
export { SettingsSection } from "./SettingsSection";
export {
	type GithubConnection,
	type GithubConnectionResponse,
	type Setting,
	type SettingsMap,
} from "./settingsTypes";
export {
	canEditWorkspaceSettings,
	DEFAULT_IN_PROGRESS_LIMIT,
	getWorkspaceDangerZoneState,
	validateBoardName,
	validateUnsavedChanges,
	validateWorkspaceName,
} from "./settingsValidation";
export { WorkloadLimitSection } from "./WorkloadLimitSection";
export { WorkspaceIdentitySection } from "./WorkspaceIdentitySection";
export { createSettingsApi };
