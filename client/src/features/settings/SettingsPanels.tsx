import { useState } from "react";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { AvatarSection } from "./AvatarSection";
import { DangerZoneSection } from "./DangerZoneSection";
import { GithubSyncSection } from "./GithubSyncSection";
import { InviteLinkSection } from "./InviteLinkSection";
import { InviteMemberSection } from "./InviteMemberSection";
import LeaveWorkspaceSection from "./LeaveWorkspaceSection";
import ManageMembersSection from "./ManageMembersSection";
import { ProfileDetails } from "./ProfileDetails";
import { SettingsSection } from "./SettingsSection";
import { canEditWorkspaceSettings } from "./settingsValidation";
import { TimezoneSection } from "./TimezoneSection";
import { WorkloadLimitSection } from "./WorkloadLimitSection";
import { WorkspaceIdentitySection } from "./WorkspaceIdentitySection";

/** Controls that change only the signed-in user's own account. */
export function ProfileSettingsPanel() {
	const { user } = useWorkspace();
	return (
		<>
			{user && <ProfileDetails />}
			<AvatarSection />
		</>
	);
}

/**
 * Controls that change the active workspace for everyone in it. The header
 * names the workspace so users can tell which one they are editing.
 */
export function WorkspaceSettingsPanel({
	section = "workspace",
	focusInvite = false,
}: {
	section?: "workspace" | "members" | "integrations";
	focusInvite?: boolean;
}) {
	const {
		user,
		activeWorkspaceId,
		activeWorkspace,
		settings,
		reloadWorkspaces,
	} = useWorkspace();
	const showToast = useShowToast();
	const [membersRefreshKey, setMembersRefreshKey] = useState(0);

	if (activeWorkspaceId === null || !activeWorkspace) {
		return (
			<p className="text-neutral-600">Select a workspace to view settings.</p>
		);
	}

	const canEdit = canEditWorkspaceSettings(activeWorkspace.role);

	return (
		<>
			<div className="mb-6 flex items-center gap-3">
				{settings.logoPath && (
					<img
						src={settings.logoPath}
						alt={`${activeWorkspace.name} logo`}
						className="size-10 shrink-0 rounded-md object-cover"
					/>
				)}
				<div className="min-w-0">
					<p className="text-xs font-medium text-neutral-600">
						Editing workspace
					</p>
					<p className="truncate text-base font-semibold text-ink">
						{activeWorkspace.name}
					</p>
				</div>
			</div>

			{!canEdit && (
				<p className="mb-4 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-600">
					Only workspace owners and admins can edit settings.
				</p>
			)}

			{section === "members" ? (
				<>
					{" "}
					<InviteMemberSection
						focusUsername={focusInvite}
						onInvited={() => setMembersRefreshKey((k) => k + 1)}
					/>
					<InviteLinkSection />
					{user && (
						<SettingsSection title="Manage Members">
							<ManageMembersSection
								workspaceId={activeWorkspaceId}
								currentUserId={user.id}
								currentUserRole={activeWorkspace.role}
								isPersonal={activeWorkspace.isPersonal}
								refreshKey={membersRefreshKey}
								onMembersChanged={() => void reloadWorkspaces()}
								showToast={showToast}
							/>
						</SettingsSection>
					)}
				</>
			) : section === "integrations" ? (
				<GithubSyncSection />
			) : (
				<>
					{" "}
					<LeaveWorkspaceSection />
					<WorkspaceIdentitySection />
					<TimezoneSection
						key={activeWorkspaceId}
						workspaceId={activeWorkspaceId}
						canEdit={canEdit}
					/>
					<WorkloadLimitSection />
					<DangerZoneSection />
				</>
			)}
		</>
	);
}
