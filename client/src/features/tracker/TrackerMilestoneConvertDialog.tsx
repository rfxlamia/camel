import { useId, useRef, useState } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import { formatDueDate, formatDueRange } from "../../shared/boardViewUtils";
import { ModalDialog } from "../../shared/ModalDialog";
import { FormField, Input } from "../../shared/ui";
import { nameClashes } from "./milestoneNameClash";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { TrackerMilestone, TrackerProject } from "./trackerTypes";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	/** The milestones no phase stands in for yet. */
	milestones: TrackerMilestone[];
	/** Runs after the phases exist, before the dialog closes. */
	onConverted: () => Promise<unknown>;
	onClose: () => void;
}

const dates = (m: TrackerMilestone) =>
	m.startDate === m.endDate
		? formatDueDate(m.startDate)
		: (formatDueRange(m.startDate, m.endDate) ?? formatDueDate(m.startDate));

/** Turns milestones into phases; a name a phase already uses must change. */
export function TrackerMilestoneConvertDialog({
	workspaceId,
	project,
	milestones,
	onConverted,
	onClose,
}: Props) {
	const id = useId();
	// Only what the person typed, so a milestone that arrives later has its name.
	const [names, setNames] = useState<Record<number, string>>({});
	const nameOf = (m: TrackerMilestone) => names[m.id] ?? m.name;
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const savingRef = useRef(false);
	const firstRef = useRef<HTMLInputElement>(null);

	const clashes = nameClashes(
		milestones.map((m) => ({ id: m.id, name: nameOf(m) })),
		project.phases.map((phase) => phase.name),
	);

	const convert = async () => {
		if (savingRef.current || clashes.size > 0) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await api.convertTrackerMilestones(
				workspaceId,
				project.id,
				milestones.map((m) => ({ id: m.id, name: nameOf(m).trim() })),
			);
			await onConverted();
			onClose();
		} catch (err) {
			setError(
				err instanceof ApiError
					? err.message
					: "Couldn't convert the milestones.",
			);
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<ModalDialog
			title="Convert milestones to phases"
			busy={saving}
			onClose={onClose}
			initialFocusRef={firstRef}
		>
			<form
				noValidate
				className="mt-4 flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					void convert();
				}}
			>
				<p className="text-muted text-sm">
					Each milestone becomes a phase with the same name and dates, after
					your existing phases.
				</p>
				{milestones.map((m, index) => (
					<FormField
						key={m.id}
						id={`${id}-${m.id}`}
						label={`Phase name for ${m.name} (${dates(m)})`}
						error={
							clashes.has(m.id)
								? nameOf(m).trim() === ""
									? "Enter a name."
									: "A phase already uses this name. Rename it."
								: undefined
						}
					>
						{(field) => (
							<Input
								{...field}
								ref={index === 0 ? firstRef : undefined}
								value={nameOf(m)}
								maxLength={200}
								aria-invalid={clashes.has(m.id) || undefined}
								onChange={(event) =>
									setNames((prev) => ({ ...prev, [m.id]: event.target.value }))
								}
								className="w-full"
							/>
						)}
					</FormField>
				))}
				{error && (
					<p role="alert" className="text-error-700 text-sm">
						{error}
					</p>
				)}
				<div className="flex justify-end gap-2">
					<button
						type="button"
						aria-disabled={saving}
						onClick={() => {
							if (!saving) onClose();
						}}
						className={secondaryButtonClass}
					>
						Cancel
					</button>
					<button
						type="submit"
						aria-disabled={saving || clashes.size > 0}
						className={primaryButtonClass}
					>
						Convert to phases
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
