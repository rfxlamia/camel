import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface Props {
	ariaLabel: string;
	title: string;
	description: string;
	onConfirm: () => void | Promise<void>;
	onCancel: () => void;
	confirmLabel?: string;
	cancelLabel?: string;
	/** Choices to make before confirming. */
	children?: React.ReactNode;
	confirmDisabled?: boolean;
}

/** Where Tab stops: of a radio group with a choice, only at that choice. */
function tabStops(panel: HTMLElement): HTMLElement[] {
	const chosen = new Set(
		Array.from(
			panel.querySelectorAll<HTMLInputElement>("input[type=radio]:checked"),
			(radio) => radio.name,
		),
	);
	return Array.from(
		panel.querySelectorAll<HTMLElement>(
			":is(button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])):not(:disabled)",
		),
	).filter(
		(el) =>
			!(el instanceof HTMLInputElement && el.type === "radio") ||
			el.checked ||
			!chosen.has(el.name),
	);
}

export default function TrackerConfirmDialog({
	ariaLabel,
	title,
	description,
	onConfirm,
	onCancel,
	confirmLabel = "Delete",
	cancelLabel = "Cancel",
	children,
	confirmDisabled,
}: Props) {
	const panelRef = useRef<HTMLDivElement>(null);
	const cancelRef = useRef<HTMLButtonElement>(null);
	// Read during render, before the Cancel button takes focus.
	const [opener] = useState(() => document.activeElement);

	// Inside a native dialog only keys from the panel reach our listener.
	useLayoutEffect(() => {
		const panel = panelRef.current;
		if (!confirmDisabled || !panel?.closest("dialog")) return;
		const active = document.activeElement;
		if (
			active === document.body ||
			(panel.contains(active) && active?.matches(":disabled"))
		) {
			cancelRef.current?.focus();
		}
	}, [confirmDisabled]);

	useEffect(() => {
		const panel = panelRef.current;
		cancelRef.current?.focus();
		return () => {
			const active = document.activeElement;
			const restore =
				active === document.body || active === null || panel?.contains(active);
			if (restore && opener instanceof HTMLElement && opener.isConnected) {
				opener.focus();
			}
		};
	}, [opener]);

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				onCancel();
				return;
			}
			if (e.key !== "Tab") return;

			const focusable = tabStops(panel);
			const first = focusable[0];
			const last = focusable.at(-1);
			if (!first || !last) return;

			// A button that becomes disabled drops the focus onto the page, or
			// keeps it without being a tab stop.
			const active = document.activeElement;
			const lost =
				!active ||
				active === document.body ||
				(panel.contains(active) && active.matches(":disabled"));
			if (lost) {
				e.preventDefault();
				(e.shiftKey ? last : first).focus();
			} else if (e.shiftKey) {
				if (active === first) {
					e.preventDefault();
					last.focus();
				}
			} else if (active === last) {
				e.preventDefault();
				first.focus();
			}
		};

		// Handle keys inside a native modal before the outer dialog consumes them.
		const target: HTMLElement | Document = panel.closest("dialog")
			? panel
			: document;
		const listen = (event: Event) => {
			if (event instanceof KeyboardEvent) handleKeyDown(event);
		};
		target.addEventListener("keydown", listen);
		return () => target.removeEventListener("keydown", listen);
	}, [onCancel]);

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
			role="dialog"
			aria-modal="true"
			aria-label={ariaLabel}
		>
			<div
				ref={panelRef}
				className="max-h-full w-full max-w-sm overflow-y-auto rounded-lg bg-white p-4 shadow-lg"
			>
				<p className="font-medium text-error-900">{title}</p>
				<p className="mt-1 text-neutral-600 text-sm">{description}</p>
				{children}
				<div className="mt-4 flex gap-2">
					<button
						ref={cancelRef}
						type="button"
						onClick={onCancel}
						className="any-pointer-coarse:min-h-11 flex-1 rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
					>
						{cancelLabel}
					</button>
					<button
						type="button"
						onClick={() => void onConfirm()}
						disabled={confirmDisabled}
						className="any-pointer-coarse:min-h-11 flex-1 disabled:cursor-not-allowed disabled:opacity-50 bg-error-500 px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-error-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						{confirmLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
