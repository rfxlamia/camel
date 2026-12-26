import { type RefObject, useId, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { FormField, Input, Textarea } from "../../shared/ui";
import { versionedSaveError } from "./projectSaveError";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";

export type EpicDraft = { title: string; description: string };

interface Props {
	onSave: (draft: EpicDraft) => Promise<unknown>;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}

/** Creates an Epic. An existing one is edited in its drawer. */
export function TrackerEpicDialog({ onSave, onClose, returnFocusRef }: Props) {
	const id = useId();
	const titleRef = useRef<HTMLInputElement>(null);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const save = async () => {
		if (savingRef.current) return;
		if (title.trim() === "") {
			setError("Enter a title for this Epic.");
			titleRef.current?.focus();
			return;
		}
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await onSave({ title, description });
			onClose();
		} catch (err) {
			const failure = "Couldn't save the Epic.";
			setError(versionedSaveError(err, failure, failure));
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<ModalDialog
			title="New epic"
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
						Create epic
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
