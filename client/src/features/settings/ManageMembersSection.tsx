import { buttonSecondaryClass } from "../../shared/atomClasses";
import type { ToastType } from "../../shared/ToastContext";
import type { WorkspaceRole } from "../../types";
import ConfirmActionDialog from "./ConfirmActionDialog";
import MemberRow from "./MemberRow";
import { notifyMembers } from "./memberSurfaceSync";
import PendingInvitesSection from "./PendingInvitesSection";
import { useManageMembers } from "./useManageMembers";

export interface ManageMembersSectionProps {
	workspaceId: number;
	currentUserId: number;
	currentUserRole: WorkspaceRole;
	isPersonal?: boolean;
	refreshKey?: number;
	onMembersChanged?: () => void;
	showToast: (msg: string, type?: ToastType) => void;
}

export default function ManageMembersSection({
	workspaceId,
	currentUserId,
	currentUserRole,
	isPersonal = false,
	refreshKey = 0,
	onMembersChanged,
	showToast,
}: ManageMembersSectionProps) {
	const {
		members,
		invites,
		setInvites,
		loading,
		loadError,
		loadMembers,
		viewerRole,
		canRemove,
		roleUpdatingIds,
		pendingRemove,
		setPendingRemove,
		pendingTransfer,
		setPendingTransfer,
		removing,
		transferring,
		membersSectionRef,
		handleRoleChange,
		handleConfirmTransfer,
		handleConfirmRemove,
		surfaceToken,
	} = useManageMembers({
		workspaceId,
		currentUserId,
		currentUserRole,
		refreshKey,
		onMembersChanged,
		showToast,
	});

	if (loading) {
		return (
			<div className="space-y-3" aria-busy="true">
				{[1, 2, 3].map((n) => (
					<div
						key={n}
						className="h-12 animate-pulse rounded-lg bg-neutral-100"
					/>
				))}
			</div>
		);
	}

	if (loadError) {
		return (
			<div className="text-sm text-neutral-600">
				<p>Couldn't load members.</p>
				<button
					type="button"
					onClick={() => void loadMembers()}
					className={`mt-2 ${buttonSecondaryClass}`}
				>
					Retry
				</button>
			</div>
		);
	}

	if (members.length === 0 && (!canRemove || invites.length === 0)) {
		return <p className="text-sm text-neutral-600">No members yet</p>;
	}

	return (
		<>
			<div
				ref={membersSectionRef}
				tabIndex={-1}
				className="space-y-6 focus:outline-none"
			>
				{members.length > 0 && (
					<ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200">
						{members.map((member) => (
							<MemberRow
								key={member.userId}
								member={member}
								viewerId={currentUserId}
								viewerRole={viewerRole}
								isPersonal={isPersonal}
								roleUpdating={roleUpdatingIds.has(member.userId)}
								onRoleChange={(m, role) => void handleRoleChange(m, role)}
								onTransfer={setPendingTransfer}
								onRemove={(memberToRemove) =>
									setPendingRemove({
										member: memberToRemove,
										workspaceId,
									})
								}
							/>
						))}
					</ul>
				)}

				{canRemove && invites.length > 0 && (
					<PendingInvitesSection
						workspaceId={workspaceId}
						invites={invites}
						onCancelled={(inviteId) => {
							setInvites((prev) => prev.filter((i) => i.id !== inviteId));
							notifyMembers(surfaceToken);
							onMembersChanged?.();
						}}
						showToast={showToast}
					/>
				)}
			</div>

			{pendingRemove && (
				<ConfirmActionDialog
					titleId="confirm-remove-member-title"
					title={`Remove ${pendingRemove.member.displayName}?`}
					description="They will lose access to this workspace and its boards."
					confirmAriaLabel="Confirm remove"
					confirmLabel="Remove"
					busyLabel="Removing..."
					busy={removing}
					tone="error"
					fallbackFocusRef={membersSectionRef}
					onConfirm={() => void handleConfirmRemove()}
					onCancel={() => setPendingRemove(null)}
				/>
			)}

			{pendingTransfer && (
				<ConfirmActionDialog
					titleId="confirm-transfer-ownership-title"
					title={`Transfer ownership to ${pendingTransfer.displayName}?`}
					description="They will own this workspace and its settings. You will become an admin."
					confirmAriaLabel="Confirm transfer"
					confirmLabel="Transfer"
					busyLabel="Transferring..."
					busy={transferring}
					tone="primary"
					fallbackFocusRef={membersSectionRef}
					onConfirm={() => void handleConfirmTransfer()}
					onCancel={() => setPendingTransfer(null)}
				/>
			)}
		</>
	);
}
