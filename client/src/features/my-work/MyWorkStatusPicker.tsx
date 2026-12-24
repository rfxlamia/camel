import { Check } from "lucide-react";
import {
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
} from "react";
import { createPortal } from "react-dom";
import { moveMenuFocus } from "../../shared/menuKeyboard";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";

export interface MyWorkStatusChoice {
	id: string;
	label: string;
	icon: ReactNode;
	checked: boolean;
	disabled: boolean;
	/** Native tooltip, used for why a choice is unavailable. */
	title?: string;
	onChoose: () => void;
}

const PANEL_WIDTH = 176;
const PANEL_HEIGHT = 88;

function enabledItems(panel: HTMLElement | null): HTMLButtonElement[] {
	return Array.from(
		panel?.querySelectorAll<HTMLButtonElement>(
			'[role="menuitemradio"]:not([aria-disabled="true"])',
		) ?? [],
	);
}

/**
 * The menu the row's status circle opens: one radio item per status. Escape
 * and outside clicks dismiss it through the shared anchored-popover contract.
 */
export function MyWorkStatusPicker({
	anchorRef,
	choices,
	onClose,
}: {
	anchorRef: RefObject<HTMLButtonElement | null>;
	choices: MyWorkStatusChoice[];
	/** `refocus` is true when focus should go back to the circle. */
	onClose: (refocus: boolean) => void;
}) {
	const panelRef = useRef<HTMLDivElement>(null);
	const handleClose = useCallback(
		(reason: AnchoredPopoverCloseReason) => onClose(reason === "escape"),
		[onClose],
	);
	const style = useAnchoredPopover({
		open: true,
		anchorRef,
		popoverRef: panelRef,
		onClose: handleClose,
		fallbackWidth: PANEL_WIDTH,
		fallbackHeight: PANEL_HEIGHT,
	});

	// Focus the current status when it is a choice, else the first enabled one,
	// else the menu itself so keys still reach it while choices load. Re-runs as
	// choices become available, but never moves focus off a choice.
	const availability = choices
		.map((c) => `${c.id}:${c.disabled ? 0 : 1}${c.checked ? 1 : 0}`)
		.join();
	useEffect(() => {
		void availability;
		const panel = panelRef.current;
		if (!panel) return;
		const active = document.activeElement;
		if (
			active?.getAttribute("role") === "menuitemradio" &&
			panel.contains(active)
		)
			return;
		const enabled = enabledItems(panel);
		const checked = enabled.find(
			(el) => el.getAttribute("aria-checked") === "true",
		);
		(checked ?? enabled[0] ?? panel).focus();
	}, [availability]);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === "Tab") {
			onClose(false);
			return;
		}
		moveMenuFocus(event, enabledItems(panelRef.current));
	};

	return createPortal(
		<div
			ref={panelRef}
			role="menu"
			aria-label="Change status"
			tabIndex={-1}
			style={style}
			onKeyDown={onKeyDown}
			className="w-44 rounded-lg border border-neutral-200 bg-white p-1 shadow-[0_8px_24px_rgba(23,42,62,0.12)]"
		>
			{choices.map((choice) => (
				<button
					key={choice.id}
					type="button"
					role="menuitemradio"
					aria-checked={choice.checked}
					aria-disabled={choice.disabled || undefined}
					title={choice.title}
					tabIndex={-1}
					onClick={() => {
						if (!choice.disabled) choice.onChoose();
					}}
					className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-neutral-900 text-sm outline-none any-pointer-coarse:min-h-11 hover:bg-neutral-100 focus-visible:bg-neutral-100 aria-checked:font-medium aria-disabled:cursor-not-allowed aria-disabled:text-neutral-500 aria-disabled:hover:bg-transparent"
				>
					{choice.icon}
					<span className="flex-1">{choice.label}</span>
					{choice.checked && (
						<Check size={14} className="text-primary-600" aria-hidden />
					)}
				</button>
			))}
		</div>,
		document.body,
	);
}
