import { type RefObject, useEffect, useRef } from "react";
import { Textarea } from "../../shared/ui";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import { CARD_DESCRIPTION_MAX_LENGTH } from "./addCardDetailLimits";

interface Props {
	open: boolean;
	anchorRef: RefObject<HTMLElement | null>;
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
			<Textarea
				ref={textareaRef}
				variant="compact"
				value={value}
				onChange={(event) => onChange(event.target.value)}
				maxLength={CARD_DESCRIPTION_MAX_LENGTH}
				rows={5}
				aria-label="Card description"
				placeholder="Add more detail…"
				className="w-full"
			/>
		</AddCardDetailPopoverShell>
	);
}
