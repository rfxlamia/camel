import { useState } from "react";
import { ApiError, api } from "../../api";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { FormField, Input } from "../../shared/ui";

export default function ChangePasswordSection() {
	const showToast = useShowToast();
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isChanging, setIsChanging] = useState(false);

	async function handleChangePassword() {
		if (newPassword.length < 8) {
			const msg = "Password must be at least 8 characters";
			setError(msg);
			showToast(msg, "error");
			return;
		}
		if (confirmPassword !== newPassword) {
			const msg = "Passwords don't match";
			setError(msg);
			showToast(msg, "error");
			return;
		}
		setError(null);
		setIsChanging(true);
		try {
			await api.changePassword(currentPassword, newPassword);
			showToast(
				"Password changed. AI tokens stay active until you revoke them.",
				"success",
			);
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
		} catch (err: unknown) {
			const msg =
				err instanceof ApiError
					? err.message
					: "Couldn't change password. Try again.";
			setError(msg);
			showToast(msg, "error");
		} finally {
			setIsChanging(false);
		}
	}

	return (
		<form
			className="space-y-3"
			onSubmit={(e) => {
				e.preventDefault();
				void handleChangePassword();
			}}
		>
			<FormField id="current-password" label="Current password">
				{(field) => (
					<Input
						{...field}
						type="password"
						autoComplete="current-password"
						value={currentPassword}
						onChange={(e) => {
							setCurrentPassword(e.target.value);
							if (error) setError(null);
						}}
						placeholder="Your current password"
						disabled={isChanging}
						className="w-full"
					/>
				)}
			</FormField>
			<FormField id="new-password" label="New password">
				{(field) => (
					<Input
						{...field}
						type="password"
						autoComplete="new-password"
						value={newPassword}
						onChange={(e) => {
							setNewPassword(e.target.value);
							if (error) setError(null);
						}}
						placeholder="At least 8 characters"
						disabled={isChanging}
						className="w-full"
					/>
				)}
			</FormField>
			<FormField id="confirm-password" label="Confirm new password">
				{(field) => (
					<Input
						{...field}
						type="password"
						autoComplete="new-password"
						value={confirmPassword}
						onChange={(e) => {
							setConfirmPassword(e.target.value);
							if (error) setError(null);
						}}
						placeholder="Repeat the new password"
						disabled={isChanging}
						aria-invalid={error ? true : undefined}
						className="w-full"
					/>
				)}
			</FormField>
			{error && <p className="text-xs text-error-500">{error}</p>}
			<p className="text-xs text-neutral-600">
				Changing your password leaves AI tokens active. Revoke them in AI
				Integrations.
			</p>
			<button
				type="submit"
				disabled={
					isChanging || currentPassword.length === 0 || newPassword.length < 8
				}
				className={buttonPrimaryClass}
			>
				{isChanging ? "Changing..." : "Change Password"}
			</button>
		</form>
	);
}
