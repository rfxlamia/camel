import { format, isValid, parseISO } from "date-fns";
import { Calendar } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import { Input } from "../../shared/ui";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import { CardInlineEditFrame } from "./CardInlineEditFrame";
import { DueDateCalendar } from "./DueDateCalendar";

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

/** A real local calendar day written as "YYYY-MM-DD", year 1000 or later. */
function isRealDate(value: string): boolean {
	const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value);
	if (match === null || Number(match[1]) < 1000) return false;
	const parsed = parseISO(value);
	// The round trip rejects rollovers such as 2026-02-31 → Mar 3.
	return isValid(parsed) && format(parsed, "yyyy-MM-dd") === value;
}

const DATE_LENGTH = "YYYY-MM-DD".length;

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
	const [attempted, setAttempted] = useState(false);
	const draftValid = draft !== "" && isRealDate(draft);
	const draftBlocked = draft !== "" && !draftValid;
	const draftChanged = draftValid && draft !== dueDate;
	// Stay quiet while a date is half typed; flag it once it is complete or
	// after a Done/Enter that could not save it.
	const showInvalid =
		draftBlocked && (draft.length >= DATE_LENGTH || attempted);
	const invalidMessageId = useId();

	useEffect(() => {
		if (!open) return;
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open]);

	const focusChip = () => {
		requestAnimationFrame(() => chipRef.current?.focus());
	};

	// The chip toggles its own popover (#286). Closing keeps a valid changed
	// draft, like a press elsewhere; a half-typed one is dropped.
	const togglePicker = () => {
		if (open) {
			if (draftChanged) void commit(draft);
			else {
				setOpen(false);
				focusChip();
			}
			return;
		}
		if (saving) return;
		setDraft(dueDate ?? "");
		setAttempted(false);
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
			if (draftBlocked) {
				setAttempted(true);
				return;
			}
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
		<CardInlineEditFrame>
			<button
				ref={chipRef}
				type="button"
				aria-label={accessibleName}
				aria-disabled={saving || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				title={title}
				onClick={togglePicker}
				className={`${chipBase} ${tone} cursor-pointer transition-colors hover:border-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-disabled:cursor-wait aria-disabled:opacity-60`}
			>
				<Calendar size={11} aria-hidden />
				{label}
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title="Due date"
				fallbackHeight={400}
				ignoreAnchorPointer
				showDone={false}
				onClose={handleClose}
			>
				<div className="flex items-center gap-2">
					<Input
						ref={inputRef}
						variant="compact"
						type="text"
						value={draft}
						placeholder="YYYY-MM-DD"
						autoComplete="off"
						spellCheck={false}
						aria-label="Due date value"
						aria-invalid={showInvalid || undefined}
						aria-describedby={showInvalid ? invalidMessageId : undefined}
						onChange={(event) => {
							setDraft(event.target.value);
							setAttempted(false);
						}}
						onKeyDown={(event) => {
							if (event.key !== "Enter") return;
							event.preventDefault();
							handleClose("done");
						}}
						className="min-w-0 flex-1"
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
				{showInvalid && (
					<p
						id={invalidMessageId}
						role="status"
						className="mt-1.5 px-1 text-error-900 text-xs"
					>
						Enter a valid date (YYYY-MM-DD)
					</p>
				)}
				<DueDateCalendar
					value={draftValid ? draft : dueDate}
					onPick={(iso) => void commit(iso)}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
