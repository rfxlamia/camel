import { X } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { FOCUS_RING } from "./myWorkNewTaskStyles";

/** Overlay, bottom-sheet/modal panel and header for the New-task dialog. */
export function MyWorkNewTaskDialogShell({
	panelRef,
	pending,
	onClose,
	children,
}: {
	panelRef: RefObject<HTMLDivElement>;
	pending: boolean;
	onClose: () => void;
	children: ReactNode;
}) {
	return (
		// The overlay scrolls, not the panel: metadata pickers render their popover
		// absolutely below the trigger, and a scrolling panel would clip it.
		<div className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-neutral-900/40 backdrop-blur-[2px] md:p-4 md:pt-[10vh] md:pb-[30vh]">
			<div
				className="fixed inset-0"
				data-testid="my-work-new-task-backdrop"
				onMouseDown={pending ? undefined : onClose}
				aria-hidden
			/>
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby="my-work-new-task-title"
				className="relative mt-auto flex w-full shrink-0 flex-col rounded-t-lg border border-neutral-200 bg-white shadow-[0_16px_48px_rgba(23,42,62,0.18)] md:mt-0 md:max-w-xl md:rounded-lg"
			>
				<header className="flex items-center justify-between px-4 pt-3.5 pb-1 md:px-5">
					<h2
						id="my-work-new-task-title"
						className="font-medium text-neutral-900 text-sm"
					>
						New task
					</h2>
					<button
						type="button"
						onClick={onClose}
						disabled={pending}
						aria-label="Close dialog"
						className={`rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 ${FOCUS_RING}`}
					>
						<X size={16} aria-hidden />
					</button>
				</header>
				{children}
			</div>
		</div>
	);
}
