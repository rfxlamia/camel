import { useEffect, useState } from "react";
import { ApiError, api } from "../../api";
import {
	buttonPrimaryClass,
	inputBaseClass,
	inputErrClass,
	inputOkClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { SettingsSection } from "./SettingsSection";
import {
	canEditWorkspaceSettings,
	validateInProgressLimit,
} from "./settingsValidation";

const INPUT_ID = "workloadInProgressLimit";
const HELP_ID = `${INPUT_ID}-help`;
const ERROR_ID = `${INPUT_ID}-error`;

/** Settings → Workload: the per-person in-progress limit (#274). */
export function WorkloadLimitSection() {
	const {
		activeWorkspace,
		activeWorkspaceId,
		settings,
		settingsVersion,
		refreshSettings,
	} = useWorkspace();
	const showToast = useShowToast();
	const canEdit = activeWorkspace
		? canEditWorkspaceSettings(activeWorkspace.role)
		: false;
	const saved = settings.workloadInProgressLimit;
	const loaded = saved !== undefined;

	const [input, setInput] = useState(loaded ? String(saved) : "");
	const [serverError, setServerError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	useEffect(() => {
		setInput(saved === undefined ? "" : String(saved));
		setServerError(null);
	}, [saved]);

	const validation = validateInProgressLimit(input);
	// Nothing to validate until the saved value loads (the input is disabled).
	const error = !loaded
		? null
		: !validation.valid
			? validation.error
			: serverError;
	const isDirty = validation.valid && validation.value !== saved;
	const canSave = canEdit && loaded && isDirty && !isSaving;

	async function handleSave() {
		if (!canSave || activeWorkspaceId === null || !validation.valid) return;
		setServerError(null);
		setIsSaving(true);
		try {
			await api.updateSettings(activeWorkspaceId, [
				{
					key: "workload_in_progress_limit",
					textValue: String(validation.value),
					version: settingsVersion,
				},
			]);
			await refreshSettings();
			showToast("Settings saved", "success");
		} catch (err: unknown) {
			if (err instanceof ApiError && err.code === "version_conflict") {
				showToast("Someone else updated settings first", "warning");
				await refreshSettings();
			} else if (err instanceof ApiError && err.status === 403) {
				showToast(
					"You don't have permission to edit workspace settings",
					"error",
				);
			} else if (err instanceof ApiError && err.status === 400) {
				setServerError(err.message);
			} else {
				showToast(
					"Couldn't save the settings. Check your connection and try again.",
					"error",
				);
			}
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<SettingsSection title="Workload">
			<div>
				<label
					htmlFor={INPUT_ID}
					className="block text-sm font-semibold text-neutral-700"
				>
					In-progress limit per person
				</label>
				<div className="mt-1 flex gap-2">
					<input
						id={INPUT_ID}
						type="text"
						inputMode="numeric"
						value={input}
						onChange={(e) => {
							setInput(e.target.value);
							if (serverError) setServerError(null);
						}}
						disabled={!canEdit || !loaded}
						aria-invalid={error !== null}
						aria-describedby={error ? `${HELP_ID} ${ERROR_ID}` : HELP_ID}
						className={`w-24 px-3 py-2 text-base ${inputBaseClass} ${error ? inputErrClass : inputOkClass}`}
					/>
					<button
						type="button"
						onClick={handleSave}
						disabled={!canSave}
						className={buttonPrimaryClass}
					>
						{isSaving ? "Saving..." : "Save"}
					</button>
				</div>
				{error && (
					<p id={ERROR_ID} role="alert" className="mt-1 text-sm text-error-500">
						{error}
					</p>
				)}
				<p id={HELP_ID} className="mt-1 text-xs text-neutral-600">
					The Dashboard suggests rebalancing when someone has more items in
					progress than this.
				</p>
			</div>
		</SettingsSection>
	);
}
