import { Folder, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProjectIcon } from "../../shared/ProjectIcon";
import { LazyProjectIconPicker } from "./LazyProjectIconPicker";
import { iconLabel } from "./projectIconSearch";

interface Props {
	icon: string | null | undefined;
	saving: boolean;
	onSave: (icon: string | null) => void | Promise<void>;
	onClose: () => void;
}

const FOCUSABLE =
	"button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

/** Modal for choosing, changing or removing a project's icon. */
export default function TrackerProjectIconDialog({
	icon,
	saving,
	onSave,
	onClose,
}: Props) {
	const panelRef = useRef<HTMLDivElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const value = icon ?? null;
	// Read during render: a cached picker autofocuses its search field in the
	// commit, before effects run, so an effect would record that field instead.
	const [opener] = useState(() => document.activeElement);

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel?.contains(document.activeElement)) {
			closeRef.current?.focus();
		}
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
				// The picker closes us itself and marks its Escape as handled.
				if (e.defaultPrevented) return;
				e.preventDefault();
				onClose();
				return;
			}
			if (e.key !== "Tab") return;
			const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE);
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!first || !last) return;
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		};
		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [onClose]);

	return (
		<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-neutral-900/40 p-4 pt-[10vh] backdrop-blur-[2px]">
			<div className="absolute inset-0" onMouseDown={onClose} aria-hidden />
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby="tracker-project-icon-title"
				aria-busy={saving}
				className="relative w-full max-w-md rounded-xl border border-neutral-200 bg-white shadow-[0_16px_48px_rgba(23,42,62,0.18)]"
			>
				<div className="flex items-center justify-between px-4 pt-3.5 pb-1">
					<h2
						id="tracker-project-icon-title"
						className="font-medium text-neutral-900 text-sm"
					>
						Project icon
					</h2>
					<button
						ref={closeRef}
						type="button"
						onClick={onClose}
						aria-label="Close"
						className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<X size={16} aria-hidden />
					</button>
				</div>
				<div className="px-4 pt-1 pb-4">
					<p className="flex items-center gap-2 text-neutral-600 text-sm">
						<span>Current:</span>
						<ProjectIcon
							name={value}
							size={16}
							className="text-neutral-700"
							fallback={
								<Folder size={16} aria-hidden className="text-neutral-500" />
							}
						/>
						<span className="font-medium text-neutral-700">
							{value ? iconLabel(value) : "No icon"}
						</span>
					</p>
					<LazyProjectIconPicker
						id="tracker-project-icon-picker"
						value={value}
						onSelect={(name) => void onSave(name)}
						onRemove={() => void onSave(null)}
						onClose={onClose}
					/>
				</div>
			</div>
		</div>
	);
}
