import { Calendar } from "lucide-react";
import { type SyntheticEvent, useEffect, useId, useRef, useState } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";

interface Props {
	dueDate: string | null;
	overdue: boolean;
	/** Omit for a read-only chip (drag overlay, previews). */
	onChange?: (dueDate: string | null) => Promise<unknown> | undefined;
}

const chipBase =
	"inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-sm font-medium";

function chipTone(dueDate: string | null, overdue: boolean): string {
	if (dueDate === null) {
		return "border border-dashed border-neutral-400 text-neutral-600";
	}
	return overdue
		? "bg-error-100 text-error-900"
		: "bg-neutral-100 text-neutral-600";
}

/** "YYYY-MM-DD" with a four-digit year; Chrome emits 0002-… while typing. */
function isPlausibleDate(value: string): boolean {
	const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value);
	return match !== null && Number(match[1]) >= 1000;
}

const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Due-date chip on a board card. With `onChange` it opens a picker in place;
 * every pointer, click and key event stays inside so the card neither starts
 * a drag nor opens its detail panel.
 */
export function CardDueDateChip({ dueDate, overdue, onChange }: Props) {
	const label = dueDate === null ? "No due date" : formatDueDate(dueDate);
	const title = overdue ? "Overdue" : "Due date";
	const tone = chipTone(dueDate, overdue);

	if (!onChange) {
		return (
			<span className={`${chipBase} ${tone}`} title={title}>
				<Calendar size={11} aria-hidden />
				{label}
			</span>
		);
	}

	return (
		<InteractiveDueDateChip
			dueDate={dueDate}
			overdue={overdue}
			onChange={onChange}
			label={label}
			title={title}
			tone={tone}
		/>
	);
}

function InteractiveDueDateChip({
	dueDate,
	overdue,
	onChange,
	label,
	title,
	tone,
}: Required<Props> & { label: string; title: string; tone: string }) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState("");
	const [saving, setSaving] = useState(false);
	const draftInvalid = draft !== "" && !isPlausibleDate(draft);
	const draftChanged = draft !== "" && !draftInvalid && draft !== dueDate;
	const invalidMessageId = useId();

	useEffect(() => {
		if (!open) return;
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open]);

	const focusChip = () => {
		requestAnimationFrame(() => chipRef.current?.focus());
	};

	const openPicker = () => {
		if (saving || open) return;
		setDraft(dueDate ?? "");
		setOpen(true);
	};

	const commit = async (next: string | null, returnFocus = true) => {
		setOpen(false);
		if (returnFocus) focusChip();
		if (next === dueDate) return;
		setSaving(true);
		try {
			await onChange(next);
		} finally {
			setSaving(false);
		}
	};

	const handleClose = (reason: AddCardDetailCloseReason) => {
		if (reason === "done") {
			if (draftInvalid) return;
			void commit(draft === "" ? dueDate : draft);
			return;
		}
		if (reason === "outside") {
			// The press landed elsewhere (another chip, the card body): keep the
			// pick, but leave focus where the user clicked.
			if (draftChanged) void commit(draft, false);
			else setOpen(false);
			return;
		}
		setOpen(false);
		focusChip();
	};

	const accessibleName =
		dueDate === null
			? "Due date: not set"
			: `Due date: ${label}${overdue ? ", overdue" : ""}`;

	return (
		<span
			className="inline-flex"
			onPointerDown={stop}
			onClick={stop}
			onKeyDown={stop}
		>
			<button
				ref={chipRef}
				type="button"
				aria-label={accessibleName}
				aria-disabled={saving || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				title={title}
				onClick={openPicker}
				className={`${chipBase} ${tone} cursor-pointer transition-colors hover:border-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-disabled:cursor-wait aria-disabled:opacity-60`}
			>
				<Calendar size={11} aria-hidden />
				{label}
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title="Due date"
				fallbackHeight={160}
				ignoreAnchorPointer
				onClose={handleClose}
			>
				<div className="flex items-center gap-2">
					<input
						ref={inputRef}
						type="date"
						value={draft}
						aria-label="Due date value"
						aria-invalid={draftInvalid || undefined}
						aria-describedby={draftInvalid ? invalidMessageId : undefined}
						onChange={(event) => setDraft(event.target.value)}
						onKeyDown={(event) => {
							if (event.key !== "Enter") return;
							event.preventDefault();
							handleClose("done");
						}}
						className="min-w-0 flex-1 rounded-md border border-neutral-500 bg-white px-2.5 py-1.5 text-neutral-900 text-sm hover:border-neutral-600 focus:border-primary-600 focus:outline-none aria-invalid:border-error-500"
					/>
					{dueDate !== null && (
						<button
							type="button"
							onClick={() => void commit(null)}
							aria-label="Clear due date"
							className="rounded-full px-2.5 py-1.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							Clear
						</button>
					)}
				</div>
				{draftInvalid && (
					<p
						id={invalidMessageId}
						role="status"
						className="mt-1.5 px-1 text-error-900 text-xs"
					>
						Enter a valid date (year 1000 or later)
					</p>
				)}
			</AddCardDetailPopoverShell>
		</span>
	);
}
