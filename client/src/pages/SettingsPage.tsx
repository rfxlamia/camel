import { Settings } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router";
import {
	canEditWorkspaceSettings,
	DangerZoneSection,
	InviteMemberSection,
	LeaveWorkspaceSection,
	ManageMembersSection,
	PasswordSettings,
	SettingsSection,
	WorkspaceIdentitySection,
} from "../features/settings";
import PageHeader from "../shared/PageHeader";
import { useShowToast } from "../shared/ToastContext";
import { useWorkspace } from "../shared/WorkspaceContext";

export default function SettingsPage() {
	const { user, activeWorkspaceId, activeWorkspace, reloadWorkspaces } =
		useWorkspace();
	const showToast = useShowToast();
	const { hash } = useLocation();

	const [membersRefreshKey, setMembersRefreshKey] = useState(0);

	const canEdit = activeWorkspace
		? canEditWorkspaceSettings(activeWorkspace.role)
		: false;

	if (activeWorkspaceId === null || !activeWorkspace) {
		return (
			<div className="p-6">
				<p className="text-neutral-600">Select a workspace to view settings.</p>
			</div>
		);
	}

	return (
		<div className="mx-auto max-w-2xl p-6">
			<div className="mb-6">
				<PageHeader
					icon={Settings}
					title="Settings"
					subtitle={activeWorkspace.name}
				/>
			</div>

			{!canEdit && (
				<p className="mb-4 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-600">
					Only workspace owners and admins can edit settings.
				</p>
			)}

			<InviteMemberSection
				focusUsername={hash === "#invite-member"}
				onInvited={() => setMembersRefreshKey((k) => k + 1)}
			/>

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

			<LeaveWorkspaceSection />

			<WorkspaceIdentitySection />

			<PasswordSettings />

			<DangerZoneSection />
		</div>
	);
}
