import { X } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";

/** Mirrors the server's `MAX_LENGTHS.cardDescription`. */
export const CARD_DESCRIPTION_MAX_LENGTH = 10000;

export type AddCardDetailCloseReason = AnchoredPopoverCloseReason | "done";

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
	const popoverRef = useRef<HTMLDivElement>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const style = useAnchoredPopover({
		open,
		anchorRef,
		popoverRef,
		onClose,
		fallbackWidth: 320,
		fallbackHeight: 220,
		ignoreAnchorPointer: false,
	});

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

	if (!open) return null;

	return createPortal(
		<div
			ref={popoverRef}
			role="dialog"
			aria-label="Description"
			className="w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-neutral-200 bg-white p-3 shadow-[0_8px_24px_rgba(23,42,62,0.14)] animate-popover-in motion-reduce:animate-none"
			style={style}
			// React portal events still bubble to AddCardForm, whose Enter
			// handler would submit the card.
			onKeyDown={(event) => {
				event.stopPropagation();
				if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
					event.preventDefault();
					onClose("done");
				}
			}}
		>
			<div className="flex items-center justify-between gap-3 px-1 pb-2">
				<h2 className="text-sm font-semibold text-neutral-900">Description</h2>
				<button
					type="button"
					onClick={() => onClose("done")}
					className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					aria-label="Close description"
				>
					<X size={16} aria-hidden />
				</button>
			</div>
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
			<div className="mt-2 flex justify-end">
				<button
					type="button"
					onClick={() => onClose("done")}
					className="bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow] hover:bg-neutral-900 hover:shadow-md motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Done
				</button>
			</div>
		</div>,
		document.body,
	);
}
