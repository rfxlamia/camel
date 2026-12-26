// #557: the Trash button of the sidebar and the mobile menu, and its popover.
import { Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { TrashList } from "../../features/tracker";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { PopoverShell } from "./shared";

export function TrashMenu({
	buttonClass,
	labelClass,
	iconSize = 18,
	sheet,
	onOpenChange,
}: {
	buttonClass: string;
	/** Hides the label on the collapsed rail. */
	labelClass?: string;
	iconSize?: number;
	sheet?: boolean;
	/** Must keep its identity between renders. */
	onOpenChange?: (open: boolean) => void;
}) {
	const { activeWorkspaceId } = useWorkspace();
	const [open, setOpen] = useState(false);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);

	const show = useCallback(
		(next: boolean) => {
			setOpen(next);
			onOpenChange?.(next);
		},
		[onOpenChange],
	);
	// Stable: the popover moves focus again whenever this changes.
	const close = useCallback(() => {
		show(false);
		buttonRef.current?.focus();
	}, [show]);

	useEffect(() => {
		if (!open) return;
		// On click, not pointerdown: the drawer's backdrop sees it first.
		const onClick = (event: MouseEvent) => {
			const wrapper = wrapperRef.current;
			// The path still holds what a dialog removed on this same press.
			const path = event.composedPath();
			const own = wrapper?.closest("dialog");
			const elsewhere = path.some(
				(node) => node instanceof HTMLDialogElement && node !== own,
			);
			if (wrapper && !path.includes(wrapper) && !elsewhere) show(false);
		};
		document.addEventListener("click", onClick);
		return () => document.removeEventListener("click", onClick);
	}, [open, show]);

	return (
		<div ref={wrapperRef} className="relative">
			<button
				ref={buttonRef}
				type="button"
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-label="Trash"
				title="Trash"
				onClick={() => show(!open)}
				className={buttonClass}
			>
				<Trash2 size={iconSize} className="shrink-0" aria-hidden />
				<span className={labelClass}>Trash</span>
			</button>
			<PopoverShell
				open={open}
				onCancel={close}
				ariaLabel="Trash"
				widthClass="w-80"
				sheet={sheet}
			>
				<div className="flex max-h-[min(32rem,calc(100dvh-12rem))] flex-col">
					<div className="flex justify-end">
						<button
							type="button"
							aria-label="Close Trash"
							onClick={close}
							className="grid size-8 place-items-center rounded-md text-muted any-pointer-coarse:size-11 hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus"
						>
							<X size={16} aria-hidden />
						</button>
					</div>
					<div className="min-h-0 overflow-y-auto overscroll-contain">
						{activeWorkspaceId != null && (
							<TrashList
								key={activeWorkspaceId}
								workspaceId={activeWorkspaceId}
							/>
						)}
					</div>
				</div>
			</PopoverShell>
		</div>
	);
}
