import { type ReactNode, useRef, useState } from "react";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import { CardInlineEditFrame } from "./CardInlineEditFrame";

interface Props {
	ariaLabel: string;
	/** Popover heading; also names its close button. */
	title: string;
	face: ReactNode;
	/** The saved value; picking it again closes without a save. */
	current: number | null;
	onChange: (next: number | null) => Promise<unknown> | undefined;
	fallbackHeight?: number;
	/** Picker body, mounted only while open. */
	renderPicker: (pick: (next: number | null) => void) => ReactNode;
}

/**
 * Inline single-select editor on a board card: the chip opens a popover
 * picker and choosing an option closes it and saves at once.
 */
export function CardSingleSelectChip({
	ariaLabel,
	title,
	face,
	current,
	onChange,
	fallbackHeight = 300,
	renderPicker,
}: Props) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);

	const focusChip = () => {
		requestAnimationFrame(() => chipRef.current?.focus());
	};

	const openPicker = () => {
		if (saving || open) return;
		setOpen(true);
	};

	const pick = async (next: number | null) => {
		setOpen(false);
		focusChip();
		if (next === current) return;
		setSaving(true);
		try {
			await onChange(next);
		} finally {
			setSaving(false);
		}
	};

	// Nothing is pending on close: picking an option already saved it.
	const handleClose = (reason: AddCardDetailCloseReason) => {
		setOpen(false);
		if (reason !== "outside") focusChip();
	};

	return (
		<CardInlineEditFrame className="inline-flex max-w-full min-w-0">
			<button
				ref={chipRef}
				type="button"
				aria-label={ariaLabel}
				aria-disabled={saving || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={openPicker}
				className="max-w-full min-w-0 cursor-pointer rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-disabled:cursor-wait aria-disabled:opacity-60"
			>
				{face}
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title={title}
				fallbackHeight={fallbackHeight}
				ignoreAnchorPointer
				showDone={false}
				onClose={handleClose}
			>
				{renderPicker((next) => void pick(next))}
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
