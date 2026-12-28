import {
	type FocusEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";

/**
 * A text button that opens a panel which scrolls instead of growing the page.
 * Escape and a press outside close it; the panel takes focus so the keyboard
 * can scroll it.
 */
export function ScrollPopover({
	triggerText,
	triggerLabel,
	dialogLabel,
	children,
}: {
	triggerText: string;
	triggerLabel: string;
	dialogLabel: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const panelId = useId();
	const handleClose = useCallback((reason: AnchoredPopoverCloseReason) => {
		setOpen(false);
		if (reason === "escape") triggerRef.current?.focus();
	}, []);
	const style = useAnchoredPopover({
		open,
		anchorRef: triggerRef,
		popoverRef: panelRef,
		onClose: handleClose,
		fallbackWidth: 576,
		fallbackHeight: 384,
	});
	// The panel is hidden until placed, so focus it on the next frame.
	useEffect(() => {
		if (!open) return;
		const frame = requestAnimationFrame(() => panelRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open]);
	// Tabbing out closes. A null target (window blur) does not.
	const onPanelBlur = (event: FocusEvent<HTMLDivElement>) => {
		const next = event.relatedTarget;
		if (!(next instanceof Node)) return;
		if (panelRef.current?.contains(next)) return;
		if (triggerRef.current?.contains(next)) return;
		setOpen(false);
	};
	return (
		<>
			<button
				ref={triggerRef}
				type="button"
				aria-expanded={open}
				aria-controls={open ? panelId : undefined}
				aria-label={triggerLabel}
				onClick={() => setOpen((current) => !current)}
				className="cursor-pointer py-1 text-[0.8125rem] font-medium text-primary-700 hover:underline any-pointer-coarse:min-h-11"
			>
				{triggerText}
			</button>
			{open &&
				createPortal(
					<div
						ref={panelRef}
						id={panelId}
						role="dialog"
						aria-label={dialogLabel}
						tabIndex={-1}
						style={style}
						onBlur={onPanelBlur}
						className="max-h-[min(24rem,calc(100vh-16px))] w-[36rem] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm tabular-nums shadow-lg outline-none transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] starting:scale-[.97] starting:opacity-0 motion-reduce:transition-none"
					>
						{children}
					</div>,
					document.body,
				)}
		</>
	);
}
