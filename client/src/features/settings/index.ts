import { createSettingsApi } from "./settingsApi";

export { AvatarSection } from "./AvatarSection";
export { default as ChangePasswordSection } from "./ChangePasswordSection";
export { useCompactLevel } from "./CompactLevelProvider";
export { DangerZoneSection } from "./DangerZoneSection";
export { GithubSyncSection } from "./GithubSyncSection";
export { InviteLinkSection } from "./InviteLinkSection";
export { InviteMemberSection } from "./InviteMemberSection";
export { InvitePopover } from "./InvitePopover";
export { default as LeaveWorkspaceSection } from "./LeaveWorkspaceSection";
// Load transport factories before UI re-exports, which can import the facade.
export { default as LogoCropper } from "./LogoCropper";
export {
	default as ManageMembersSection,
	type ManageMembersSectionProps,
} from "./ManageMembersSection";
export { subscribeMembers } from "./memberSurfaceSync";
export { PasswordSettings } from "./PasswordSettings";
export {
	SettingsModalProvider,
	type SettingsSectionId,
	useSettingsModal,
} from "./SettingsModalContext";
export {
	ProfileSettingsPanel,
	WorkspaceSettingsPanel,
} from "./SettingsPanels";
export { SettingsSection } from "./SettingsSection";
export {
	type GithubConnection,
	type GithubConnectionResponse,
	type Setting,
	type SettingsMap,
} from "./settingsTypes";
export {
	canEditWorkspaceSettings,
	getWorkspaceDangerZoneState,
	validateBoardName,
	validateUnsavedChanges,
	validateWorkspaceName,
} from "./settingsValidation";
export { ThemeProvider, useTheme } from "./ThemeProvider";
export { WorkloadLimitSection } from "./WorkloadLimitSection";
export { WorkspaceIdentitySection } from "./WorkspaceIdentitySection";
export { createSettingsApi };
