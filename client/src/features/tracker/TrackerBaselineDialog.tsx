import { type RefObject, useId, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { FormField, Input } from "../../shared/ui";
import { versionedSaveError } from "./projectSaveError";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";

interface Props {
	/** Saves a baseline under the name; throws when it is refused. */
	onSave: (name: string) => Promise<unknown>;
	onClose: () => void;
	returnFocusRef: RefObject<HTMLElement | null>;
}

/** Names a new baseline of the project's Timeline. */
export function TrackerBaselineDialog({
	onSave,
	onClose,
	returnFocusRef,
}: Props) {
	const id = useId();
	const nameRef = useRef<HTMLInputElement>(null);
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [name, setName] = useState("");
	const [missing, setMissing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const save = async () => {
		if (savingRef.current) return;
		if (name.trim() === "") {
			setMissing(true);
			nameRef.current?.focus();
			return;
		}
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await onSave(name.trim());
			onClose();
		} catch (err) {
			// A baseline has no version, so no save conflicts with another.
			setError(versionedSaveError(err, "Couldn't save the baseline.", ""));
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<ModalDialog
			title="Save schedule snapshot"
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
					hint="Save today's phases and task dates for comparison. This snapshot cannot be changed or deleted."
					error={missing ? "Enter a name for this baseline." : undefined}
				>
					{(field) => (
						<Input
							{...field}
							ref={nameRef}
							value={name}
							maxLength={100}
							onChange={(event) => {
								setName(event.target.value);
								setMissing(false);
							}}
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
						className={secondaryButtonClass}
						disabled={saving}
						onClick={onClose}
					>
						Cancel
					</button>
					<button
						type="submit"
						className={primaryButtonClass}
						disabled={saving}
					>
						Save
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
