import { X } from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useRef,
} from "react";

/** Where a popover renders: only an open modal dialog itself can be reached. */
export function dialogRoot(anchor: HTMLElement | null): HTMLElement {
	return anchor?.closest("dialog") ?? document.body;
}

interface Props {
	title: string;
	/** A save is running: every way of closing is ignored. */
	busy: boolean;
	onClose: () => void;
	/** Gets focus on open; the Close button by default. */
	initialFocusRef?: RefObject<HTMLElement | null>;
	/** Gets focus on close when what opened the dialog is gone by then. */
	returnFocusRef?: RefObject<HTMLElement | null>;
	/** In the middle, or as a drawer along the right edge. */
	placement?: "center" | "right";
	/** A drawer with room for two columns, whose title bar stays in sight. */
	wide?: boolean;
	/** Beside the Close button. */
	actions?: ReactNode;
	children: ReactNode;
}

const PLACEMENT = {
	center: "m-auto w-11/12 max-w-md rounded-xl border",
	right:
		"my-0 mr-0 ml-auto h-dvh max-h-none w-full animate-panel-in overscroll-contain border-l open:flex open:flex-col motion-reduce:animate-none",
};

/** Native modal shell: title, Close and focus. Its keys never reach a dialog below. */
export function ModalDialog({
	title,
	busy,
	onClose,
	initialFocusRef,
	returnFocusRef,
	placement = "center",
	wide = false,
	actions,
	children,
}: Props) {
	const titleId = useId();
	const dialogRef = useRef<HTMLDialogElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		const opener = document.activeElement;
		dialog.showModal();
		(initialFocusRef ?? closeRef).current?.focus();
		return () => {
			const active = document.activeElement;
			const restoreFocus = active === document.body || dialog.contains(active);
			dialog.close();
			const target = returnFocusRef?.current ?? opener;
			if (restoreFocus && target instanceof HTMLElement && target.isConnected) {
				target.focus();
			}
		};
	}, [initialFocusRef, returnFocusRef]);

	// A save or a live update can remove the control that had focus.
	useEffect(() => {
		if (document.activeElement === document.body) closeRef.current?.focus();
	});

	const close = () => {
		if (!busy) onClose();
	};

	return (
		<dialog
			ref={dialogRef}
			aria-modal="true"
			aria-labelledby={titleId}
			aria-busy={busy}
			onCancel={(event) => {
				// A file input's bubbles up to here.
				if (event.target !== event.currentTarget) return;
				event.preventDefault();
				close();
			}}
			onKeyDown={(event) => {
				if (event.key !== "Escape" && event.key !== "Tab") return;
				event.stopPropagation();
				// A layer inside, like an open picker, took this Escape.
				if (event.key === "Tab" || event.defaultPrevented) return;
				event.preventDefault();
				close();
			}}
			onClose={(event) => {
				// Browsers can force a modal shut, for example with the back gesture.
				if (event.currentTarget.open) return;
				onClose();
				// Still rendered after that: the owner wants it to stay.
				queueMicrotask(() => {
					const dialog = dialogRef.current;
					if (dialog && !dialog.open) dialog.showModal();
				});
			}}
			className={`${PLACEMENT[placement]} ${placement === "center" ? "" : wide ? "max-w-200" : "max-w-120"} border-line bg-elevated p-4 text-content shadow-lg backdrop:bg-body/40`}
		>
			<div
				className={`flex items-center justify-between gap-3 ${wide ? "sticky -top-4 z-20 -mx-4 -mt-4 border-line border-b bg-elevated px-4 py-3" : ""}`}
			>
				<h2 id={titleId} className="mr-auto font-semibold text-base">
					{title}
				</h2>
				{actions}
				<button
					ref={closeRef}
					type="button"
					onClick={close}
					aria-label="Close"
					className="rounded-md p-1.5 text-muted transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
				>
					<X size={18} aria-hidden />
				</button>
			</div>
			{children}
		</dialog>
	);
}
