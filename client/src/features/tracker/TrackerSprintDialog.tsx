import { type RefObject, useId, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { FormField, Input, Textarea } from "../../shared/ui";
import { isVersionConflict, versionedSaveError } from "./projectSaveError";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { SprintChanges } from "./trackerSprintApi";
import type { TrackerSprint } from "./trackerTypes";

interface Props {
	/** The sprint to edit, at its latest version; leave out to create one. */
	sprint?: TrackerSprint;
	/** Saves the changed fields; `version` is the one the manager edited. */
	onSave: (changes: SprintChanges, version: number) => Promise<unknown>;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}

const FIELDS = ["name", "goal", "startDate", "endDate"] as const;
type Draft = Record<(typeof FIELDS)[number], string>;

const toDraft = (sprint?: TrackerSprint): Draft => ({
	name: sprint?.name ?? "",
	goal: sprint?.goal ?? "",
	startDate: sprint?.startDate ?? "",
	endDate: sprint?.endDate ?? "",
});

/** Only what differs from `base`; a date that was emptied is cleared. */
function changesOf(draft: Draft, base: Draft): SprintChanges {
	const changes: SprintChanges = {};
	if (draft.name.trim() !== base.name) changes.name = draft.name.trim();
	if (draft.goal.trim() !== base.goal) changes.goal = draft.goal.trim();
	if (draft.startDate !== base.startDate) {
		changes.startDate = draft.startDate || null;
	}
	if (draft.endDate !== base.endDate) changes.endDate = draft.endDate || null;
	return changes;
}

/** Creates a sprint, or edits its name, goal and planned dates. */
export function TrackerSprintDialog({
	sprint,
	onSave,
	onClose,
	returnFocusRef,
}: Props) {
	const id = useId();
	const nameRef = useRef<HTMLInputElement>(null);
	const endRef = useRef<HTMLInputElement>(null);
	// What the draft is compared with: the version the manager last saw.
	const [base, setBase] = useState(sprint);
	const [draft, setDraft] = useState(() => toDraft(sprint));
	const [conflicted, setConflicted] = useState(false);
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [invalid, setInvalid] = useState<Partial<Draft>>({});
	const running = sprint?.state === "running";

	// After a conflict the latest version arrives with a reload. Fields the
	// manager did not touch follow it, and the next save builds on it.
	if (conflicted && sprint && base && sprint.version > base.version) {
		const shown = toDraft(base);
		const latest = toDraft(sprint);
		const next = { ...draft };
		for (const field of FIELDS) {
			if (draft[field] === shown[field]) next[field] = latest[field];
		}
		setDraft(next);
		setBase(sprint);
		setConflicted(false);
	}

	const set = (field: keyof Draft, value: string) => {
		setDraft((prev) => ({ ...prev, [field]: value }));
		setInvalid({});
	};

	/** The first field the server would refuse, shown and focused. */
	const refuse = (): boolean => {
		if (sprint && draft.name.trim() === "") {
			setInvalid({ name: "Enter a name for this sprint." });
			nameRef.current?.focus();
			return true;
		}
		const { startDate, endDate } = draft;
		const reason =
			running && !endDate
				? "A running sprint needs an end date."
				: startDate && endDate && endDate < startDate
					? "The end date must be on or after the start date."
					: null;
		if (!reason) return false;
		setInvalid({ endDate: reason });
		endRef.current?.focus();
		return true;
	};

	const save = async () => {
		if (savingRef.current || refuse()) return;
		const changes = changesOf(draft, toDraft(base));
		if (sprint && Object.keys(changes).length === 0) {
			onClose();
			return;
		}
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await onSave(changes, base?.version ?? 0);
			onClose();
		} catch (err) {
			if (isVersionConflict(err)) setConflicted(true);
			setError(
				versionedSaveError(
					err,
					"Couldn't save the sprint.",
					"Someone else changed this sprint first. Check it, then save again.",
				),
			);
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<ModalDialog
			title={base ? `Edit ${base.name}` : "New sprint"}
			busy={saving}
			onClose={onClose}
			initialFocusRef={nameRef}
			returnFocusRef={returnFocusRef}
		>
			<form
				noValidate
				className="mt-4 flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<FormField
					id={`${id}-name`}
					label="Name"
					hint={
						sprint
							? undefined
							: "Leave it empty to number the sprint automatically."
					}
					error={invalid.name}
				>
					{(field) => (
						<Input
							{...field}
							ref={nameRef}
							value={draft.name}
							maxLength={200}
							onChange={(event) => set("name", event.target.value)}
							className="w-full"
						/>
					)}
				</FormField>
				<FormField id={`${id}-goal`} label="Goal">
					{(field) => (
						<Textarea
							{...field}
							value={draft.goal}
							maxLength={1000}
							rows={3}
							onChange={(event) => set("goal", event.target.value)}
							placeholder="What should be true when it ends?"
							className="w-full"
						/>
					)}
				</FormField>
				<div className="grid gap-4 sm:grid-cols-2">
					<FormField
						id={`${id}-start`}
						label="Start date"
						hint={running ? "The sprint is running, so this stays." : undefined}
					>
						{(field) => (
							<Input
								{...field}
								type="date"
								value={draft.startDate}
								readOnly={running}
								aria-disabled={running || undefined}
								onChange={(event) => set("startDate", event.target.value)}
								className="w-full tabular-nums"
							/>
						)}
					</FormField>
					<FormField id={`${id}-end`} label="End date" error={invalid.endDate}>
						{(field) => (
							<Input
								{...field}
								ref={endRef}
								type="date"
								value={draft.endDate}
								onChange={(event) => set("endDate", event.target.value)}
								className="w-full tabular-nums"
							/>
						)}
					</FormField>
				</div>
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
						aria-disabled={saving}
						className={primaryButtonClass}
					>
						{sprint ? "Save changes" : "Create sprint"}
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
