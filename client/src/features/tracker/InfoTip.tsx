import { Info } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

/** An info button; its text appears on hover or focus. */
export function InfoTip({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	const id = useId();
	const [open, setOpen] = useState(false);
	return (
		<div
			className="relative ml-auto"
			onMouseEnter={() => setOpen(true)}
			onMouseLeave={(e) => {
				if (!e.currentTarget.contains(document.activeElement)) setOpen(false);
			}}
		>
			<button
				type="button"
				aria-label={label}
				aria-describedby={open ? id : undefined}
				onFocus={() => setOpen(true)}
				onBlur={() => setOpen(false)}
				onClick={(e) => {
					e.currentTarget.focus();
					setOpen(true);
				}}
				onKeyDown={(e) => {
					if (e.key === "Escape") setOpen(false);
				}}
				className="grid size-8 cursor-help place-items-center rounded-sm text-label hover:bg-surface focus-visible:outline-focus"
			>
				<Info aria-hidden size={18} />
			</button>
			{open && (
				<div
					role="tooltip"
					id={id}
					className="absolute right-0 top-full z-20 w-64 max-w-[65vw] space-y-2 rounded-md border border-line bg-elevated p-3 text-sm text-content shadow-md"
				>
					{children}
				</div>
			)}
		</div>
	);
}
