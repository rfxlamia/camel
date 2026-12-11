import { Plus } from "lucide-react";
import { useId, useState } from "react";
import {
	buttonGhostClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
	inputOkClass,
} from "../../shared/atomClasses";

/** "Add milestone" button that opens a small name + date form. */
export function TrackerMilestoneForm({
	onAdd,
}: {
	/** Resolves when added; rejects with the message to show. */
	onAdd: (name: string, date: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [date, setDate] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const id = useId();

	if (!open) {
		return (
			<button
				type="button"
				className={buttonSecondaryClass}
				onClick={() => setOpen(true)}
			>
				<Plus aria-hidden className="size-4" />
				Add milestone
			</button>
		);
	}

	const close = () => {
		setOpen(false);
		setName("");
		setDate("");
		setError(null);
	};

	return (
		<form
			aria-label="Add milestone"
			className="flex flex-wrap items-end gap-2"
			onSubmit={async (e) => {
				e.preventDefault();
				setSaving(true);
				setError(null);
				try {
					await onAdd(name.trim(), date);
					close();
				} catch (err) {
					setError(
						err instanceof Error ? err.message : "Couldn't add the milestone.",
					);
				} finally {
					setSaving(false);
				}
			}}
		>
			<label
				className="flex flex-col text-neutral-600 text-xs"
				htmlFor={`${id}-name`}
			>
				Name
				<input
					id={`${id}-name`}
					className={inputOkClass}
					value={name}
					maxLength={200}
					required
					onChange={(e) => setName(e.target.value)}
				/>
			</label>
			<label
				className="flex flex-col text-neutral-600 text-xs"
				htmlFor={`${id}-date`}
			>
				Date
				<input
					id={`${id}-date`}
					type="date"
					className={inputOkClass}
					value={date}
					required
					onChange={(e) => setDate(e.target.value)}
				/>
			</label>
			<button
				type="submit"
				className={buttonPrimaryClass}
				disabled={saving || name.trim() === "" || date === ""}
			>
				Add
			</button>
			<button type="button" className={buttonGhostClass} onClick={close}>
				Cancel
			</button>
			{error && (
				<p role="alert" className="w-full text-error-700 text-xs">
					{error}
				</p>
			)}
		</form>
	);
}
