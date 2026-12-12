import { Plus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
	buttonGhostClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
	inputBaseClass,
	inputOkClass,
} from "../../shared/atomClasses";
import "./trackerRoadmap.css";

/** Right edge of the nearest clipping ancestor, or the viewport. */
function clipRight(el: HTMLElement): number {
	for (let node = el.parentElement; node; node = node.parentElement) {
		if (getComputedStyle(node).overflowX !== "visible") {
			return node.getBoundingClientRect().right;
		}
	}
	return window.innerWidth;
}

export function TrackerMilestoneForm({
	defaultDate,
	onAdd,
}: {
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
	const rootRef = useRef<HTMLDivElement>(null);
	const popoverRef = useRef<HTMLDivElement>(null);
	const [alignRight, setAlignRight] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const nameRef = useRef<HTMLInputElement>(null);
	const savingRef = useRef(false);
	savingRef.current = saving;

	const close = () => {
		setOpen(false);
		triggerRef.current?.focus();
	};

	// The toolbar left-packs below the project breakpoint, so the trigger can
	// sit mid-row; flip to right-aligned when the popover would be clipped.
	useLayoutEffect(() => {
		if (!open) return;
		const popover = popoverRef.current;
		if (popover && popover.getBoundingClientRect().right > clipRight(popover)) {
			setAlignRight(true);
		}
	}, [open]);

	useEffect(() => {
		if (!open) return;
		nameRef.current?.focus();
		const onPointer = (event: PointerEvent) => {
			const root = rootRef.current;
			if (!root || root.contains(event.target as Node) || savingRef.current) {
				return;
			}
			setOpen(false);
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || savingRef.current) return;
			event.preventDefault();
			setOpen(false);
			triggerRef.current?.focus();
		};
		document.addEventListener("pointerdown", onPointer);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onPointer);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	const rangeInvalid = Boolean(startDate && endDate && endDate < startDate);
	const fieldClass = `mt-1.5 block min-h-11 w-full px-3 text-sm ${inputBaseClass} ${inputOkClass}`;

	return (
		<div ref={rootRef} className="relative">
			<button
				ref={triggerRef}
				type="button"
				className={buttonSecondaryClass}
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
					setAlignRight(false);
					setOpen(true);
				}}
			>
				<Plus aria-hidden className="size-4" />
				Add milestone
			</button>
			{open && (
				<div
					ref={popoverRef}
					className={`tracker-milestone-popover absolute top-[calc(100%+0.5rem)] z-40 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-neutral-200 bg-white p-4 text-ink shadow-lg @min-[48rem]/project:right-0 @min-[48rem]/project:left-auto ${alignRight ? "right-0 left-auto" : "left-0"}`}
				>
					<h2 id={`${id}-heading`} className="font-semibold text-base">
						Add milestone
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
							Start date
							<input
								type="date"
								className={fieldClass}
								value={startDate}
								required
								onChange={(event) => setStartDate(event.target.value)}
							/>
						</label>
						<label className="font-medium text-neutral-700 text-sm">
							End date
							<input
								type="date"
								className={fieldClass}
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
