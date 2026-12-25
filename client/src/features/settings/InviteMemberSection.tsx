import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { FormField, Input, Select } from "../../shared/ui";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { notifyMembers } from "./memberSurfaceSync";
import { SettingsSection } from "./SettingsSection";
import { canEditWorkspaceSettings } from "./settingsValidation";

export function InviteMemberSection({
	focusUsername,
	onInvited,
	fieldId = "invite-member",
}: {
	focusUsername?: boolean;
	onInvited?: () => void;
	fieldId?: string;
}) {
	const { activeWorkspaceId, activeWorkspace, reloadWorkspaces } =
		useWorkspace();
	const showToast = useShowToast();
	const canEdit = activeWorkspace
		? canEditWorkspaceSettings(activeWorkspace.role)
		: false;

	const [inviteUsername, setInviteUsername] = useState("");
	const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
	const [inviteError, setInviteError] = useState<string | null>(null);
	const [isInviting, setIsInviting] = useState(false);
	const usernameRef = useRef<HTMLInputElement>(null);
	const surface = useRef({});

	useEffect(() => {
		if (focusUsername && canEdit) usernameRef.current?.focus();
	}, [canEdit, focusUsername]);

	async function handleInviteMember() {
		if (!canEdit || activeWorkspaceId === null) return;
		const trimmed = inviteUsername.trim();
		if (!trimmed) {
			setInviteError("Username is required");
			return;
		}
		setInviteError(null);
		setIsInviting(true);
		try {
			await api.addWorkspaceMember(activeWorkspaceId, {
				username: trimmed,
				role: inviteRole,
			});
			showToast("Invite sent", "success");
			setInviteUsername("");
			notifyMembers(surface.current);
			onInvited?.();
			void reloadWorkspaces();
		} catch (err: unknown) {
			if (err instanceof ApiError) {
				setInviteError(err.message);
				showToast(err.message, "error");
			} else {
				const msg = "Couldn't send the invite. Try again.";
				setInviteError(msg);
				showToast(msg, "error");
			}
		} finally {
			setIsInviting(false);
		}
	}

	if (!canEdit) return null;

	return (
		<SettingsSection title="Invite Member">
			<p className="text-sm text-neutral-600 mb-4">
				Add a teammate to this workspace by their username.
			</p>
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start">
				<FormField
					id={fieldId}
					label="Username"
					labelHidden
					error={inviteError}
					className="flex-1"
				>
					{(field) => (
						<Input
							{...field}
							ref={usernameRef}
							type="text"
							value={inviteUsername}
							onChange={(e) => {
								setInviteUsername(e.target.value);
								setInviteError(null);
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") handleInviteMember();
							}}
							placeholder="Username"
							disabled={isInviting}
							className="w-full"
						/>
					)}
				</FormField>
				<Select
					aria-label="Role"
					value={inviteRole}
					onChange={(e) => setInviteRole(e.target.value as "member" | "admin")}
					disabled={isInviting}
					className="w-full sm:w-auto"
				>
					<option value="member">Member</option>
					<option value="admin">Admin</option>
				</Select>
				<button
					type="button"
					onClick={handleInviteMember}
					disabled={isInviting || !inviteUsername.trim()}
					className={`${buttonPrimaryClass} sm:h-10`}
				>
					{isInviting ? "Sending..." : "Invite"}
				</button>
			</div>
		</SettingsSection>
	);
}
