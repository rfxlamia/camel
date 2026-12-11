import { X } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";

export type AddCardDetailCloseReason = AnchoredPopoverCloseReason | "done";

interface Props {
	open: boolean;
	anchorRef: RefObject<HTMLElement>;
	title: string;
	fallbackHeight: number;
	onClose: (reason: AddCardDetailCloseReason) => void;
	/** When true, a press on the anchor does not dismiss as "outside". */
	ignoreAnchorPointer?: boolean;
	/** False for pickers that apply each choice at once; X still closes. */
	showDone?: boolean;
	/** Moves focus to the panel on open, for content with nothing to focus. */
	autoFocusDialog?: boolean;
	children: ReactNode;
}

/**
 * Portaled panel shared by the add-card detail popovers (description,
 * checklist). Children own their own autofocus.
 */
export function AddCardDetailPopoverShell({
	open,
	anchorRef,
	title,
	fallbackHeight,
	onClose,
	ignoreAnchorPointer = false,
	showDone = true,
	autoFocusDialog = false,
	children,
}: Props) {
	const popoverRef = useRef<HTMLDivElement>(null);

	// After the first frame: the panel stays hidden until it is positioned,
	// and a hidden element ignores focus().
	useEffect(() => {
		if (!open || !autoFocusDialog) return;
		const frame = requestAnimationFrame(() => popoverRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open, autoFocusDialog]);
	const style = useAnchoredPopover({
		open,
		anchorRef,
		popoverRef,
		onClose,
		fallbackWidth: 320,
		fallbackHeight,
		ignoreAnchorPointer,
	});

	if (!open) return null;

	return createPortal(
		<div
			ref={popoverRef}
			role="dialog"
			aria-label={title}
			tabIndex={autoFocusDialog ? -1 : undefined}
			className="w-[min(20rem,calc(100vw-1rem))] rounded-lg focus:outline-none border border-neutral-200 bg-white p-3 shadow-[0_8px_24px_rgba(23,42,62,0.14)] animate-popover-in motion-reduce:animate-none"
			style={style}
			// React portal events still bubble to AddCardForm, whose Enter
			// handler would submit the card.
			onKeyDown={(event) => {
				event.stopPropagation();
				// A child that already handled the key (a composer sending, a date
				// input committing) keeps it: closing here would unmount it mid-
				// send or commit a second time.
				if (event.defaultPrevented) return;
				if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
					event.preventDefault();
					onClose("done");
				}
			}}
		>
			<div className="flex items-center justify-between gap-3 px-1 pb-2">
				<h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
				<button
					type="button"
					onClick={() => onClose("done")}
					className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					aria-label={`Close ${title.toLowerCase()}`}
				>
					<X size={16} aria-hidden />
				</button>
			</div>
			{children}
			{showDone && (
				<div className="mt-2 flex justify-end">
					<button
						type="button"
						onClick={() => onClose("done")}
						className="bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow] hover:bg-neutral-900 hover:shadow-md motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						Done
					</button>
				</div>
			)}
		</div>,
		document.body,
	);
}
