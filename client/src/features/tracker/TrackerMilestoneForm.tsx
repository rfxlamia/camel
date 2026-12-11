import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
	buttonGhostClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
	inputBaseClass,
	inputOkClass,
} from "../../shared/atomClasses";

export function TrackerMilestoneForm({
	defaultDate,
	onAdd,
}: {
	defaultDate: string;
	onAdd: (name: string, date: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [date, setDate] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const id = useId();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const nameRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!open || !dialog) return;
		if (!dialog.open) {
			if (typeof dialog.showModal === "function") dialog.showModal();
			else dialog.open = true;
		}
		nameRef.current?.focus();
	}, [open]);

	const close = () => {
		dialogRef.current?.close?.();
		setOpen(false);
		triggerRef.current?.focus();
	};

	const fieldClass = `mt-1.5 block min-h-11 w-full px-3 text-sm ${inputBaseClass} ${inputOkClass}`;

	return (
		<>
			<button
				ref={triggerRef}
				type="button"
				className={buttonSecondaryClass}
				onClick={() => {
					setName("");
					setDate(defaultDate);
					setError(null);
					setOpen(true);
				}}
			>
				<Plus aria-hidden className="size-4" />
				Add milestone
			</button>
			{open && (
				<dialog
					ref={dialogRef}
					aria-labelledby={`${id}-heading`}
					className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-neutral-200 bg-white p-5 text-ink shadow-lg backdrop:bg-ink/30"
					onCancel={(event) => {
						event.preventDefault();
						if (!saving) close();
					}}
				>
					<h2 id={`${id}-heading`} className="font-semibold text-lg">
						Add milestone
					</h2>
					<form
						aria-labelledby={`${id}-heading`}
						className="mt-4 grid gap-3"
						onSubmit={async (event) => {
							event.preventDefault();
							if (saving || !name.trim() || !date) return;
							setSaving(true);
							setError(null);
							try {
								await onAdd(name.trim(), date);
								close();
							} catch (err) {
								setError(
									err instanceof Error
										? err.message
										: "Couldn't add the milestone.",
								);
							} finally {
								setSaving(false);
							}
						}}
					>
						<label className="font-medium text-neutral-700 text-sm">
							Name
							<input
								ref={nameRef}
								className={fieldClass}
								value={name}
								maxLength={200}
								required
								onChange={(event) => setName(event.target.value)}
							/>
						</label>
						<label className="font-medium text-neutral-700 text-sm">
							Date
							<input
								type="date"
								className={fieldClass}
								value={date}
								required
								onChange={(event) => setDate(event.target.value)}
							/>
						</label>
						{error && (
							<p role="alert" className="text-error-700 text-sm">
								{error}
							</p>
						)}
						<div className="mt-1 flex justify-end gap-2">
							<button
								type="button"
								className={buttonGhostClass}
								disabled={saving}
								onClick={close}
							>
								Cancel
							</button>
							<button
								type="submit"
								className={buttonPrimaryClass}
								disabled={saving || !name.trim() || !date}
							>
								Add
							</button>
						</div>
					</form>
				</dialog>
			)}
		</>
	);
}
