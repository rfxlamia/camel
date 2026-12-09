import { type RefObject, useEffect, useRef } from "react";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import { CARD_DESCRIPTION_MAX_LENGTH } from "./addCardDetailLimits";

interface Props {
	open: boolean;
	anchorRef: RefObject<HTMLElement>;
	value: string;
	onChange: (value: string) => void;
	onClose: (reason: AddCardDetailCloseReason) => void;
}

export function AddCardDescriptionPopover({
	open,
	anchorRef,
	value,
	onChange,
	onClose,
}: Props) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		if (!open) return;
		const frame = requestAnimationFrame(() => {
			const textarea = textareaRef.current;
			if (!textarea) return;
			textarea.focus();
			textarea.setSelectionRange(textarea.value.length, textarea.value.length);
		});
		return () => cancelAnimationFrame(frame);
	}, [open]);

	return (
		<AddCardDetailPopoverShell
			open={open}
			anchorRef={anchorRef}
			title="Description"
			fallbackHeight={220}
			onClose={onClose}
		>
			<textarea
				ref={textareaRef}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				maxLength={CARD_DESCRIPTION_MAX_LENGTH}
				rows={5}
				aria-label="Card description"
				placeholder="Add more detail…"
				className="w-full resize-y rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-neutral-900 text-sm hover:border-neutral-500 focus:border-primary-600 focus:outline-none"
			/>
		</AddCardDetailPopoverShell>
	);
}
