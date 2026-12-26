import type React from "react";
import { useEffect, useRef } from "react";

export type Mode = "kanban" | "agent";

export function navLinkClass({ isActive }: { isActive: boolean }): string {
	const base =
		"flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-[color,background-color,scale] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
	return isActive
		? `${base} bg-selected font-medium text-selected-text`
		: `${base} text-label hover:bg-body/5 hover:text-body`;
}

/**
 * True while a workspace overlay (create, switch confirm, required picker or
 * a pending invite) must sit on top of everything. Mobile drawer and the
 * Settings modal both step aside for it. Tolerates partial test mocks.
 */
export function workspaceOverlayRequired(ws: {
	createWorkspaceOpen?: boolean;
	switchConfirm?: { open: boolean };
	pickerRequired?: boolean;
	activeWorkspaceId?: number | null;
	pendingInvites?: { id: number }[];
	remindedInviteIds?: number[];
}): boolean {
	const reminded = ws.remindedInviteIds ?? [];
	return Boolean(
		ws.createWorkspaceOpen ||
			ws.switchConfirm?.open ||
			(ws.pickerRequired && ws.activeWorkspaceId === null) ||
			(ws.pendingInvites ?? []).some((invite) => !reminded.includes(invite.id)),
	);
}

/** Accessible name of the Focus nav link; it says when a session is live. */
export function focusNavLabel(sessionActive: boolean): string {
	return sessionActive ? "Focus, session active" : "Focus";
}

/** Small dot on the Focus icon's corner while a focus session is live. */
export function FocusActiveDot() {
	return (
		<span
			data-focus-active-dot
			aria-hidden
			className="absolute top-1.5 left-6 size-2 rounded-full bg-primary-600 ring-2 ring-white"
		/>
	);
}

/* ------------------------------------------------------------------ */
/*  Shared popover shell (SignOutPopover pattern)                      */
/* ------------------------------------------------------------------ */

const POPOVER_FOCUSABLE_SELECTOR =
	"button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

function trapPopoverFocus(event: KeyboardEvent, panel: HTMLElement) {
	const focusable = Array.from(
		panel.querySelectorAll<HTMLElement>(POPOVER_FOCUSABLE_SELECTOR),
	).filter((element) => !element.hasAttribute("disabled"));
	const first = focusable[0];
	const last = focusable.at(-1);
	if (!first || !last) return;
	if (event.shiftKey && document.activeElement === first) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && document.activeElement === last) {
		event.preventDefault();
		first.focus();
	}
}

function handlePopoverKeyDown(
	event: React.KeyboardEvent<HTMLDivElement>,
	panel: HTMLElement | null,
	onCancel: () => void,
) {
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		onCancel();
		return;
	}
	if (event.key !== "Tab" || !panel) return;
	event.stopPropagation();
	trapPopoverFocus(event.nativeEvent, panel);
}

function usePopoverFocusLifecycle(
	open: boolean,
	panelRef: React.RefObject<HTMLDivElement | null>,
	onCancel: () => void,
) {
	useEffect(() => {
		if (!open) return;
		const panel = panelRef.current;
		panel?.querySelector<HTMLElement>(POPOVER_FOCUSABLE_SELECTOR)?.focus();
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				onCancel();
				return;
			}
			if (event.key !== "Tab" || !panel?.contains(event.target as Node)) return;
			event.stopPropagation();
			trapPopoverFocus(event, panel);
		};
		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [open, onCancel, panelRef]);
}

interface PopoverShellProps {
	open: boolean;
	onCancel: () => void;
	placement?: "right" | "top";
	ariaLabel: string;
	children: React.ReactNode;
	widthClass?: string;
	/** A full-width panel at the bottom of the screen, without an arrow. */
	sheet?: boolean;
}

export function PopoverShell({
	open,
	onCancel,
	placement = "right",
	ariaLabel,
	children,
	widthClass = "w-56",
	sheet,
}: PopoverShellProps) {
	const panelRef = useRef<HTMLDivElement>(null);
	usePopoverFocusLifecycle(open, panelRef, onCancel);

	if (!open) return null;

	const positionClasses =
		placement === "right"
			? "left-full ml-2 bottom-0"
			: "bottom-full mb-4 left-0";

	const arrowClasses =
		placement === "right"
			? "absolute left-0 bottom-4 -translate-y-1/2 -translate-x-1 w-2 h-2 rotate-45 bg-elevated border-l border-b border-line"
			: "absolute left-4 bottom-0 translate-y-1/2 w-2 h-2 rotate-45 bg-elevated border-r border-b border-line";

	return (
		<div
			ref={panelRef}
			onKeyDown={(event) =>
				handlePopoverKeyDown(event, panelRef.current, onCancel)
			}
			data-overlay-layer="popover"
			className={
				sheet
					? "fixed inset-x-0 bottom-0 z-50"
					: `absolute z-50 ${positionClasses}`
			}
			role="dialog"
			aria-label={ariaLabel}
		>
			<div
				className={`relative rounded-lg border border-line bg-elevated p-3 shadow-lg ${sheet ? "w-full" : widthClass}`}
			>
				{!sheet && <div className={arrowClasses} />}
				{children}
			</div>
		</div>
	);
}
