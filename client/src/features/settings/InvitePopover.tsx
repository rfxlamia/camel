import { UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { InviteLinkSection } from "./InviteLinkSection";

export function InvitePopover() {
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const panel = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		panel.current?.focus();
		function dismiss(event: Event) {
			if (
				event.target instanceof Node &&
				!panel.current?.contains(event.target) &&
				!trigger.current?.contains(event.target)
			)
				setOpen(false);
		}
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("focusin", dismiss);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("focusin", dismiss);
		};
	}, [open]);

	return (
		<div className="relative shrink-0">
			<button
				type="button"
				aria-haspopup="dialog"
				ref={trigger}
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-pill bg-action px-3 text-sm font-semibold text-on-action shadow-sm hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
			>
				<UserPlus size={15} aria-hidden />
				Invite
			</button>
			{open && (
				<div
					ref={panel}
					role="dialog"
					aria-label="Invite Link"
					tabIndex={-1}
					className="absolute right-0 top-full z-40 mt-2 max-h-[65dvh] w-[min(40rem,calc(100vw-4rem))] overflow-y-auto rounded-lg bg-white shadow-lg outline-none [&>div]:mb-0"
					onKeyDown={(event) => {
						if (
							event.key !== "Escape" ||
							panel.current?.querySelector('[aria-modal="true"]')
						)
							return;
						event.stopPropagation();
						setOpen(false);
						trigger.current?.focus();
					}}
				>
					<InviteLinkSection />
				</div>
			)}
		</div>
	);
}
