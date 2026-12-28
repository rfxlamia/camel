import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useAnchoredPopover } from "../../shared/useAnchoredPopover";

export function TimelineMenu({
	label,
	title,
	trigger,
	children,
	phaseTour = false,
	disabled = false,
}: {
	label: string;
	title: string;
	trigger: ReactNode;
	children: (close: () => void) => ReactNode;
	phaseTour?: boolean;
	disabled?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<HTMLButtonElement>(null);
	const popoverRef = useRef<HTMLDivElement>(null);
	function close() {
		setOpen(false);
		anchorRef.current?.focus();
	}
	const style = useAnchoredPopover({
		open,
		anchorRef,
		popoverRef,
		fallbackWidth: 304,
		fallbackHeight: 160,
		onClose: (reason) => {
			if (popoverRef.current?.querySelector('[aria-busy="true"]')) return;
			if (reason === "escape") close();
			else setOpen(false);
		},
	});
	useLayoutEffect(() => {
		if (disabled && open && !popoverRef.current?.querySelector("form"))
			setOpen(false);
	}, [disabled, open]);
	if (disabled && !open) return null;
	return (
		<div
			onBlur={(event) => {
				if (
					event.relatedTarget &&
					!event.currentTarget.contains(event.relatedTarget) &&
					!popoverRef.current?.querySelector("form")
				)
					setOpen(false);
			}}
		>
			<button
				type="button"
				ref={anchorRef}
				aria-label={label}
				title={title}
				data-tour={phaseTour ? "add-phase" : undefined}
				aria-expanded={open}
				onClick={() => {
					if (!popoverRef.current?.querySelector('[aria-busy="true"]'))
						setOpen(!open);
				}}
				className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-muted hover:bg-subtle aria-expanded:bg-subtle focus-visible:outline-2 focus-visible:outline-focus"
			>
				{trigger}
			</button>
			{open && (
				<div
					ref={popoverRef}
					role="group"
					aria-label={label}
					style={style}
					className="flex max-h-[calc(100dvh-1rem)] w-[min(19rem,calc(100vw-1rem))] flex-col gap-1 overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-lg"
				>
					{children(close)}
				</div>
			)}
		</div>
	);
}
