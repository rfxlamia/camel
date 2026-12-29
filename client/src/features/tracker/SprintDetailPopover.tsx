import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
} from "react";
import { createPortal } from "react-dom";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";

/**
 * An ended sprint's details, in a panel that scrolls instead of growing the
 * card it was opened from. Escape and a press outside close it.
 */
export function SprintDetailPopover({
	open,
	anchorRef,
	onClose,
	id,
	label,
	children,
}: {
	open: boolean;
	anchorRef: RefObject<HTMLElement | null>;
	onClose: () => void;
	id: string;
	label: string;
	children: ReactNode;
}) {
	const panelRef = useRef<HTMLDivElement>(null);
	const handleClose = useCallback(
		(reason: AnchoredPopoverCloseReason) => {
			onClose();
			if (reason === "escape") anchorRef.current?.focus();
		},
		[onClose, anchorRef],
	);
	const style = useAnchoredPopover({
		open,
		anchorRef,
		popoverRef: panelRef,
		onClose: handleClose,
		fallbackWidth: 544,
		fallbackHeight: 480,
	});
	// The panel is hidden until placed, so focus it on the next frame.
	useEffect(() => {
		if (!open) return;
		const frame = requestAnimationFrame(() => panelRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open]);
	if (!open) return null;
	return createPortal(
		<div
			ref={panelRef}
			id={id}
			role="dialog"
			aria-label={label}
			tabIndex={-1}
			style={style}
			className="max-h-[min(34rem,calc(100vh-16px))] w-[34rem] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-neutral-200 bg-white p-4 text-sm tabular-nums shadow-lg outline-none transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] starting:scale-[.97] starting:opacity-0 motion-reduce:transition-none"
		>
			{children}
		</div>,
		document.body,
	);
}
