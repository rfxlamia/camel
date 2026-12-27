import { useEffect, useRef } from "react";

/** The existing "Switch focus?" confirmation, shared by every way into focus. */
export function FocusSwitchDialog({
	onConfirm,
	onCancel,
	pending,
}: {
	onConfirm: () => void;
	onCancel: () => void;
	pending: boolean;
}) {
	const panelRef = useRef<HTMLDivElement>(null);
	const cancelRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		cancelRef.current?.focus();
	}, []);

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				onCancel();
				return;
			}
			if (e.key !== "Tab") return;
			e.stopPropagation();

			const focusable = panel.querySelectorAll<HTMLElement>(
				"button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
			);
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!first || !last) return;

			if (e.shiftKey) {
				if (document.activeElement === first) {
					e.preventDefault();
					last.focus();
				}
			} else if (document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		};

		// Captured: the task drawer below keeps its keys to itself.
		document.addEventListener("keydown", handleKeyDown, true);
		return () => document.removeEventListener("keydown", handleKeyDown, true);
	}, [onCancel]);

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
			role="dialog"
			aria-modal="true"
			aria-label="Switch focus"
		>
			<div
				ref={panelRef}
				className="w-full max-w-sm rounded-lg border border-neutral-200 bg-white p-4 shadow-lg"
			>
				<p className="font-medium text-neutral-900">Switch focus?</p>
				<p className="mt-1 text-neutral-600 text-sm">
					Your current focus will be finished and the time you&apos;ve worked
					will be kept.
				</p>
				<div className="mt-4 flex gap-2">
					<button
						ref={cancelRef}
						type="button"
						disabled={pending}
						onClick={onCancel}
						className="flex-1 rounded-full border border-neutral-300 bg-neutral-100 px-3 py-1.5 text-sm font-medium text-primary-700 hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-60"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={pending}
						onClick={() => void onConfirm()}
						className="flex-1 bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						Switch focus
					</button>
				</div>
			</div>
		</div>
	);
}
