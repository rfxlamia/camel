import { useEffect, useRef, useState } from "react";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	InviteLinkSection,
	InviteMemberSection,
	ManageMembersSection,
	SettingsSection,
	subscribeMembers,
} from "../settings";
import { WorkloadSection } from "./WorkloadSection";

/** Workspace → Team: members, workload, and availability (#563). */
export function TeamPage() {
	const { activeWorkspaceId, activeWorkspace, user, reloadWorkspaces } =
		useWorkspace();
	const showToast = useShowToast();
	const [membersRefreshKey, setMembersRefreshKey] = useState(0);
	const [reloadKey, setReloadKey] = useState(0);
	const surface = useRef({});

	useEffect(
		() =>
			subscribeMembers(surface.current, () => {
				setReloadKey((key) => key + 1);
			}),
		[],
	);

	if (activeWorkspaceId === null) return null;
	return (
		<div className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">
			<section aria-labelledby="members-heading">
				<h2
					id="members-heading"
					className="font-semibold text-sm text-neutral-800"
				>
					Members
				</h2>
				<InviteMemberSection
					fieldId="team-invite-member"
					onInvited={() => setMembersRefreshKey((key) => key + 1)}
				/>
				<InviteLinkSection />
				{user && activeWorkspace && (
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
			</section>
			<WorkloadSection workspaceId={activeWorkspaceId} reloadKey={reloadKey} />
		</div>
	);
}
