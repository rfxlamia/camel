import { type RefObject, useId, useRef, useState } from "react";
import { FormField, Input, Textarea } from "../../shared/ui";
import { epicSaveError, isVersionConflict } from "./epicState";
import { TrackerModalDialog } from "./TrackerModalDialog";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { TrackerEpic } from "./trackerTypes";

export type EpicDraft = { title: string; description: string };

interface Props {
	/** The Epic to edit, at its latest version; leave out to create one. */
	epic?: TrackerEpic;
	/** Saves the changed fields; `version` is the one the member edited. */
	onSave: (changes: Partial<EpicDraft>, version: number) => Promise<unknown>;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}

const EMPTY = { title: "", description: "", version: 0 };

/** Creates an Epic, or edits its title and description. */
export function TrackerEpicDialog({
	epic,
	onSave,
	onClose,
	returnFocusRef,
}: Props) {
	const id = useId();
	const titleRef = useRef<HTMLInputElement>(null);
	// What the draft is compared with: the version the member last saw.
	const [base, setBase] = useState(epic ?? EMPTY);
	const [title, setTitle] = useState(base.title);
	const [description, setDescription] = useState(base.description);
	const [conflicted, setConflicted] = useState(false);
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// After a conflict the latest version arrives with a reload. Fields the
	// member did not touch follow it, and the next save builds on it.
	if (conflicted && epic && epic.version > base.version) {
		if (title === base.title) setTitle(epic.title);
		if (description === base.description) setDescription(epic.description);
		setBase(epic);
		setConflicted(false);
	}

	const save = async () => {
		if (savingRef.current) return;
		if (title.trim() === "") {
			setError("Enter a title for this Epic.");
			titleRef.current?.focus();
			return;
		}
		const changes: Partial<EpicDraft> = {};
		if (title !== base.title) changes.title = title;
		if (description !== base.description) changes.description = description;
		if (Object.keys(changes).length === 0) {
			onClose();
			return;
		}
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await onSave(changes, base.version);
			onClose();
		} catch (err) {
			if (isVersionConflict(err)) setConflicted(true);
			setError(
				epicSaveError(
					err,
					"Couldn't save the Epic.",
					"Someone else changed this Epic first. Check it, then save again.",
				),
			);
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<TrackerModalDialog
			title={epic ? `Edit ${epic.key}` : "New epic"}
			busy={saving}
			onClose={onClose}
			initialFocusRef={titleRef}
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
				<FormField id={`${id}-title`} label="Title">
					{(field) => (
						<Input
							{...field}
							ref={titleRef}
							value={title}
							required
							onChange={(event) => setTitle(event.target.value)}
							placeholder="What should be true when it's done?"
							className="w-full"
						/>
					)}
				</FormField>
				<FormField id={`${id}-description`} label="Description">
					{(field) => (
						<Textarea
							{...field}
							value={description}
							rows={4}
							onChange={(event) => setDescription(event.target.value)}
							className="w-full"
						/>
					)}
				</FormField>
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
						{epic ? "Save changes" : "Create epic"}
					</button>
				</div>
			</form>
		</TrackerModalDialog>
	);
}
