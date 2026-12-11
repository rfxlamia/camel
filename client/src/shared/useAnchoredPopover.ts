import {
	type CSSProperties,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useState,
} from "react";
import { computePopoverPosition, type ViewportRect } from "./popoverPlacement";

export type AnchoredPopoverCloseReason = "escape" | "outside";

interface UseAnchoredPopoverOptions {
	open: boolean;
	anchorRef: RefObject<HTMLElement>;
	popoverRef: RefObject<HTMLElement>;
	onClose: (reason: AnchoredPopoverCloseReason) => void;
	/** Size used until the panel has been measured. */
	fallbackWidth: number;
	fallbackHeight: number;
	/** When true (default), a press inside the anchor does not count as outside. */
	ignoreAnchorPointer?: boolean;
}

interface PopoverPositionState {
	top: number;
	left: number;
	originX: number;
	placement: "above" | "below";
}

/**
 * Fixed-position placement for a portaled panel anchored to an element, plus
 * the dismiss contract: Escape (captured before anything else sees it) and
 * a mousedown outside the panel both call `onClose`.
 */
export function useAnchoredPopover({
	open,
	anchorRef,
	popoverRef,
	onClose,
	fallbackWidth,
	fallbackHeight,
	ignoreAnchorPointer = true,
}: UseAnchoredPopoverOptions): CSSProperties {
	const [position, setPosition] = useState<PopoverPositionState | null>(null);

	// Kept separate from the dismiss effect: an unstable `onClose` must not
	// reset and re-measure the position on every render.
	useLayoutEffect(() => {
		if (!open) return;

		const updatePosition = () => {
			const anchor = anchorRef.current;
			if (!anchor) return;
			const trigger: ViewportRect = anchor.getBoundingClientRect();
			const popover = popoverRef.current;
			const popoverWidth = popover?.offsetWidth || fallbackWidth;
			const popoverHeight = popover?.offsetHeight || fallbackHeight;
			const next = computePopoverPosition({
				trigger,
				popoverWidth,
				popoverHeight,
				viewportWidth: window.innerWidth,
				viewportHeight: window.innerHeight,
			});
			const top = Math.min(
				Math.max(next.top, 8),
				Math.max(8, window.innerHeight - popoverHeight - 8),
			);
			setPosition({
				top,
				left: next.left,
				originX: Math.min(
					Math.max(trigger.left - next.left, 8),
					Math.max(popoverWidth - 8, 8),
				),
				placement: next.placement,
			});
		};

		setPosition(null);
		updatePosition();
		const raf = requestAnimationFrame(updatePosition);
		window.addEventListener("resize", updatePosition);
		document.addEventListener("scroll", updatePosition, true);
		const resizeObserver =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(updatePosition)
				: null;
		if (popoverRef.current && resizeObserver) {
			resizeObserver.observe(popoverRef.current);
		}
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", updatePosition);
			document.removeEventListener("scroll", updatePosition, true);
			resizeObserver?.disconnect();
		};
	}, [anchorRef, fallbackHeight, fallbackWidth, open, popoverRef]);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: MouseEvent) => {
			const target = event.target;
			if (!(target instanceof Node)) return;
			if (popoverRef.current?.contains(target)) return;
			if (ignoreAnchorPointer && anchorRef.current?.contains(target)) return;
			onClose("outside");
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			// A widget inside the popover that is open itself (a mention list)
			// takes this Escape; the next one closes the popover.
			const target = event.target;
			if (
				target instanceof Element &&
				popoverRef.current?.contains(target) &&
				target.closest("[data-owns-escape]")
			) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			onClose("escape");
		};
		document.addEventListener("mousedown", onPointerDown);
		document.addEventListener("keydown", onKeyDown, true);
		return () => {
			document.removeEventListener("mousedown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown, true);
		};
	}, [anchorRef, ignoreAnchorPointer, onClose, open, popoverRef]);

	return {
		position: "fixed",
		top: position?.top ?? 0,
		left: position?.left ?? 0,
		zIndex: 50,
		visibility: position ? "visible" : "hidden",
		transformOrigin: position
			? `${position.originX}px ${position.placement === "below" ? "top" : "bottom"}`
			: undefined,
	};
}
