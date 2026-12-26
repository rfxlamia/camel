import { type RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { moveMenuFocus } from "../../shared/menuKeyboard";
import { useAnchoredPopover } from "../../shared/useAnchoredPopover";

export interface PlanningChoice {
	id: string;
	label: string;
	onChoose: () => void;
}

interface Props {
	label: string;
	anchorRef: RefObject<HTMLButtonElement | null>;
	choices: PlanningChoice[];
	onClose: () => void;
}

const menuItems = (panel: HTMLElement | null) =>
	Array.from(panel?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

/** A short menu at its button: where a Task can go, or what can be done. */
export function TrackerPlanningMenu({
	label,
	anchorRef,
	choices,
	onClose,
}: Props) {
	const panelRef = useRef<HTMLDivElement>(null);
	const style = useAnchoredPopover({
		open: true,
		anchorRef,
		popoverRef: panelRef,
		onClose: (reason) => {
			onClose();
			if (reason === "escape") anchorRef.current?.focus();
		},
		fallbackWidth: 224,
		fallbackHeight: 160,
	});
	// The hidden panel cannot take focus before it has its place.
	const placed = style.visibility === "visible";
	useEffect(() => {
		if (placed) menuItems(panelRef.current)[0]?.focus();
	}, [placed]);
	// A live change can take the focused entry away, or move it.
	const offered = choices.map(({ id }) => id).join();
	useEffect(() => {
		if (!placed || !offered) return;
		if (document.activeElement === document.body) {
			menuItems(panelRef.current)[0]?.focus();
		}
	}, [placed, offered]);

	return createPortal(
		<div
			ref={panelRef}
			data-app-ui
			role="menu"
			aria-label={label}
			tabIndex={-1}
			style={style}
			onKeyDown={(event) => {
				if (event.key !== "Tab") {
					moveMenuFocus(event, menuItems(panelRef.current));
					return;
				}
				// From here Tab goes on from the button, not from the page's end.
				anchorRef.current?.focus();
				onClose();
			}}
			className="max-h-[min(20rem,calc(100vh-1rem))] w-56 overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface p-1 shadow-lg"
		>
			{choices.map(({ id, label: text, onChoose }) => (
				<button
					key={id}
					type="button"
					role="menuitem"
					tabIndex={-1}
					onClick={onChoose}
					className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-content text-sm outline-none wrap-anywhere any-pointer-coarse:min-h-11 hover:bg-subtle focus-visible:bg-subtle focus-visible:outline-2 focus-visible:outline-focus focus-visible:-outline-offset-2"
				>
					{text}
				</button>
			))}
		</div>,
		// Under an open modal dialog only the dialog itself can be reached.
		anchorRef.current?.closest("dialog") ?? document.body,
	);
}
