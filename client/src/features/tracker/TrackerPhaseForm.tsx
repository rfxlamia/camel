import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { buttonGhostClass, buttonPrimaryClass } from "../../shared/atomClasses";
import { Input } from "../../shared/ui";
import "./trackerRoadmap.css";

export function TrackerPhaseForm({
	canAdd,
	onClose,
	defaultDate,
	onAdd,
}: {
	/** False hides the button; a form that is open stays until it is closed. */
	canAdd: boolean;
	onClose?: () => void;
	defaultDate: string;
	onAdd: (name: string, startDate: string, endDate: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const id = useId();

	const triggerRef = useRef<HTMLButtonElement>(null);
	const nameRef = useRef<HTMLInputElement>(null);
	const close = () => {
		setOpen(false);
		if (onClose) onClose();
		else triggerRef.current?.focus();
	};
	useEffect(() => {
		if (open) nameRef.current?.focus();
	}, [open]);
	if (!canAdd && !open) return null;
	const rangeInvalid = Boolean(startDate && endDate && endDate < startDate);
	return (
		<div className="peer">
			<button
				ref={triggerRef}
				disabled={saving}
				type="button"
				className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-subtle"
				aria-expanded={open}
				onClick={() => {
					if (open) {
						close();
						return;
					}
					setName("");
					setStartDate(defaultDate);
					setEndDate(defaultDate);
					setError(null);
					setOpen(true);
				}}
			>
				<Plus aria-hidden className="size-4" />
				Add phase
			</button>
			{open && (
				<div aria-busy={saving} className="tracker-phase-popover p-2 text-ink">
					<h2 hidden id={`${id}-heading`} className="font-semibold text-base">
						Add phase
					</h2>
					<form
						aria-labelledby={`${id}-heading`}
						className="mt-3 grid gap-3"
						onSubmit={async (event) => {
							event.preventDefault();
							if (
								saving ||
								!name.trim() ||
								!startDate ||
								!endDate ||
								rangeInvalid
							) {
								return;
							}
							setSaving(true);
							setError(null);
							try {
								await onAdd(name.trim(), startDate, endDate);
								close();
							} catch (err) {
								setError(
									err instanceof Error
										? err.message
										: "Couldn't add the phase.",
								);
							} finally {
								setSaving(false);
							}
						}}
					>
						<label className="font-medium text-neutral-700 text-sm">
							Name
							<Input
								ref={nameRef}
								className="mt-1.5 block w-full"
								value={name}
								maxLength={200}
								required
								onChange={(event) => setName(event.target.value)}
							/>
						</label>
						<label className="font-medium text-neutral-700 text-sm">
							Start date
							<Input
								type="date"
								className="mt-1.5 block w-full"
								value={startDate}
								required
								onChange={(event) => setStartDate(event.target.value)}
							/>
						</label>
						<label className="font-medium text-neutral-700 text-sm">
							End date
							<Input
								type="date"
								className="mt-1.5 block w-full"
								value={endDate}
								required
								onChange={(event) => setEndDate(event.target.value)}
							/>
						</label>
						{rangeInvalid && (
							<p role="alert" className="text-error-700 text-sm">
								End date must be on or after the start date.
							</p>
						)}
						{error && (
							<p role="alert" className="text-error-700 text-sm">
								{error}
							</p>
						)}
						<div className="flex justify-end gap-2">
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
								disabled={
									saving ||
									!name.trim() ||
									!startDate ||
									!endDate ||
									rangeInvalid
								}
							>
								Add
							</button>
						</div>
					</form>
				</div>
			)}
		</div>
	);
}
