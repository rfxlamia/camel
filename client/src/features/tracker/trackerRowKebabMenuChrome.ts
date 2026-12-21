import {
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { computePopoverPosition } from "../../shared/popoverPlacement";
import type { TrackerRowDatePopoverHandle } from "./TrackerRowDatePopover";

/** Matches the panel's `w-72` so placement uses its real width. */
export const KEBAB_PANEL_WIDTH = 288;
const KEBAB_PANEL_FALLBACK_HEIGHT = 400;

export type KebabActiveField =
	| "column"
	| "date"
	| "project"
	| "phase"
	| "priority"
	| "assignee"
	| "label"
	| null;

export function useTrackerRowKebabMenuChrome({
	anchorRef,
	idPrefix,
	open,
	onOpenChange,
}: {
	anchorRef: RefObject<HTMLElement | null>;
	idPrefix: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [activeField, setActiveField] = useState<KebabActiveField>(null);
	const pendingFieldRef = useRef<KebabActiveField>(null);
	const pendingCloseRef = useRef(false);
	const datePopoverRef = useRef<TrackerRowDatePopoverHandle>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const prevOpenRef = useRef(open);
	const [panelCoords, setPanelCoords] = useState<{
		top: number;
		left: number;
		maxHeight: number;
	} | null>(null);

	useEffect(() => {
		if (!open) setActiveField(null);
	}, [open]);

	const requestField = useCallback((next: KebabActiveField) => {
		setActiveField((current) => {
			if (current === "date" && next !== "date" && next !== null) {
				if (datePopoverRef.current?.tryClose() === false) return current;
				pendingFieldRef.current = next;
				return null;
			}
			return next;
		});
	}, []);

	useEffect(() => {
		if (activeField !== null) return;

		if (pendingCloseRef.current) {
			pendingCloseRef.current = false;
			onOpenChange(false);
			return;
		}

		if (pendingFieldRef.current !== null) {
			const pending = pendingFieldRef.current;
			pendingFieldRef.current = null;
			setActiveField(pending);
		}
	}, [activeField, onOpenChange]);

	const closePanel = useCallback(() => {
		if (activeField === "date") {
			if (datePopoverRef.current?.tryClose() === false) return;
			pendingCloseRef.current = true;
			setActiveField(null);
			return;
		}
		onOpenChange(false);
	}, [activeField, onOpenChange]);

	useEffect(() => {
		if (prevOpenRef.current && !open) {
			anchorRef.current?.focus();
		}
		prevOpenRef.current = open;
	}, [open, anchorRef]);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: MouseEvent) => {
			const target = e.target as Node;
			if (panelRef.current?.contains(target)) return;
			if (anchorRef.current?.contains(target)) return;
			const datePopover = document.querySelector(
				`[data-tracker-row-date-popover="${idPrefix}"]`,
			);
			if (datePopover?.contains(target)) return;
			closePanel();
		};
		document.addEventListener("mousedown", onPointerDown);
		return () => document.removeEventListener("mousedown", onPointerDown);
	}, [open, closePanel, anchorRef, idPrefix]);

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (
				e.key === "Escape" &&
				!e.defaultPrevented &&
				(activeField === null || activeField === "date")
			)
				closePanel();
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [open, closePanel, activeField]);

	useEffect(() => {
		if (!open) return;
		const focusTarget = panelRef.current?.querySelector<HTMLElement>(
			"button:not([disabled])",
		);
		(focusTarget ?? panelRef.current)?.focus();
	}, [open]);

	useLayoutEffect(() => {
		if (!open) {
			setPanelCoords(null);
			return;
		}

		const updatePosition = () => {
			const anchor = anchorRef.current;
			if (!anchor) return;
			const triggerRect = anchor.getBoundingClientRect();
			const panel = panelRef.current;
			// Natural height (content + borders), independent of the current maxHeight.
			const naturalHeight = panel
				? panel.scrollHeight + (panel.offsetHeight - panel.clientHeight)
				: 0;
			const position = computePopoverPosition({
				trigger: triggerRect,
				popoverWidth: KEBAB_PANEL_WIDTH,
				popoverHeight: naturalHeight || KEBAB_PANEL_FALLBACK_HEIGHT,
				align: "right",
				viewportWidth: window.innerWidth,
				viewportHeight: window.innerHeight,
			});
			setPanelCoords({
				top: position.top,
				left: position.left,
				maxHeight: position.maxHeight,
			});
		};

		updatePosition();
		window.addEventListener("resize", updatePosition);
		document.addEventListener("scroll", updatePosition, true);
		const resizeObserver =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(updatePosition)
				: null;
		if (panelRef.current && resizeObserver)
			resizeObserver.observe(panelRef.current);
		return () => {
			window.removeEventListener("resize", updatePosition);
			document.removeEventListener("scroll", updatePosition, true);
			resizeObserver?.disconnect();
		};
	}, [open, anchorRef]);

	return {
		panelRef,
		panelCoords,
		activeField,
		requestField,
		closePanel,
		datePopoverRef,
	};
}
