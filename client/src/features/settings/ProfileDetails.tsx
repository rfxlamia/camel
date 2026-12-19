import { useState } from "react";
import { api } from "../../api";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import { FormField, Input } from "../../shared/ui";
import { useWorkspace } from "../../shared/WorkspaceContext";
export function ProfileDetails() {
	const { user, onDisplayNameChange } = useWorkspace();
	const [name, setName] = useState(user.displayName);
	const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
		"idle",
	);
	const disabled =
		!name.trim() || name.trim() === user.displayName || status === "saving";
	return (
		<form
			className="mb-6 space-y-4"
			onSubmit={async (event) => {
				event.preventDefault();
				if (disabled) return;
				setStatus("saving");
				try {
					const { displayName } = await api.updateProfile(name.trim());
					onDisplayNameChange?.(displayName);
					setName(displayName);
					setStatus("saved");
				} catch {
					setStatus("error");
				}
			}}
		>
			<div className="space-y-1">
				<h3 className="text-md font-semibold text-content">Profile</h3>
				<p className="text-sm text-muted">@{user.username}</p>
				<div className="flex flex-wrap gap-2 text-sm text-content">
					<span className="break-all">{user.email || "No email added"}</span>
					{user.email && (
						<span className="text-muted">
							{user.emailVerified ? "Verified" : "Unverified"}
						</span>
					)}
				</div>
			</div>
			<div className="flex flex-col gap-3 sm:flex-row sm:items-end">
				<FormField
					id="profile-display-name"
					label="Display name"
					className="min-w-0 flex-1"
				>
					{(field) => (
						<Input
							{...field}
							className="w-full"
							required
							maxLength={50}
							value={name}
							disabled={status === "saving"}
							onChange={(event) => {
								setName(event.target.value);
								setStatus("idle");
							}}
						/>
					)}
				</FormField>
				<button
					type="submit"
					className={buttonPrimaryClass}
					disabled={disabled}
				>
					Save name
				</button>
			</div>
			{status === "error" && (
				<p role="alert">Could not save your name. Try again.</p>
			)}
			{status === "saved" && <p role="status">Name saved.</p>}
		</form>
	);
}
