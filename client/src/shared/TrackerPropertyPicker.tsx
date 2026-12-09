import {
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { computePopoverPosition, POPOVER_WIDTH } from "./popoverPlacement";
import { TrackerPropertyPickerPanel } from "./TrackerPropertyPickerPanel";

export interface PickerOption {
	id: string;
	label: string;
	hint?: string;
	icon?: ReactNode;
	selected: boolean;
}

interface Props {
	placeholder: string;
	value?: string;
	emptyText?: string;
	triggerTitle?: string;
	icon: ReactNode;
	searchPlaceholder: string;
	options: PickerOption[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSelect: (id: string) => void;
	multiple?: boolean;
	/**
	 * "chip" is the labelled pill used in forms; "inline" is an icon-only
	 * trigger for dense surfaces such as a list row.
	 */
	variant?: "chip" | "inline";
	/**
	 * Accessible name for the trigger. Required for the inline variant, which
	 * has no visible label; optional on chips whose value alone is ambiguous.
	 */
	triggerLabel?: string;
	align?: "left" | "right";
	/**
	 * "compact" matches label chips in the detail rail. "row" is the quiet,
	 * borderless trigger for a tracker list row — placeholder text with no
	 * pill, chosen values as a tinted pill, per the creative brief's
	 * borderless Badge/Tag atom.
	 */
	size?: "default" | "compact" | "row";
	/**
	 * Suppresses the value/placeholder text on a "chip" trigger, leaving only
	 * the icon — the same visual idea as "inline", without switching variant
	 * (so the popover stays non-portaled).
	 */
	iconOnly?: boolean;
}

export function TrackerPropertyPicker({
	placeholder,
	value,
	emptyText = placeholder,
	triggerTitle,
	icon,
	searchPlaceholder,
	options,
	open,
	onOpenChange,
	onSelect,
	multiple = false,
	variant = "chip",
	triggerLabel,
	align = "left",
	size = "default",
	iconOnly = false,
}: Props) {
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const [popoverCoords, setPopoverCoords] = useState<{
		top: number;
		left: number;
	} | null>(null);
	const [popoverPositioned, setPopoverPositioned] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const popoverRef = useRef<HTMLDivElement>(null);
	const listboxId = useId();

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return options;
		return options.filter(
			(o) =>
				o.label.toLowerCase().includes(q) ||
				(o.hint?.toLowerCase().includes(q) ?? false),
		);
	}, [options, query]);

	useEffect(() => {
		if (!open) setQuery("");
		setActive(0);
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: MouseEvent) => {
			const target = e.target as Node;
			if (rootRef.current?.contains(target)) return;
			if (popoverRef.current?.contains(target)) return;
			onOpenChange(false);
		};
		document.addEventListener("mousedown", onPointerDown);
		return () => document.removeEventListener("mousedown", onPointerDown);
	}, [open, onOpenChange]);

	useLayoutEffect(() => {
		if (!open || variant !== "inline") {
			setPopoverCoords(null);
			setPopoverPositioned(false);
			return;
		}

		const updatePosition = () => {
			const trigger = triggerRef.current;
			const popover = popoverRef.current;
			if (!trigger) return;
			const triggerRect = trigger.getBoundingClientRect();
			const popoverHeight = popover?.offsetHeight ?? 280;
			const popoverWidth = popover?.offsetWidth ?? POPOVER_WIDTH;
			const position = computePopoverPosition({
				trigger: triggerRect,
				popoverWidth,
				popoverHeight,
				align,
				viewportWidth: window.innerWidth,
				viewportHeight: window.innerHeight,
			});
			setPopoverCoords({ top: position.top, left: position.left });
			setPopoverPositioned(true);
		};

		updatePosition();
		const raf = requestAnimationFrame(updatePosition);
		window.addEventListener("resize", updatePosition);
		document.addEventListener("scroll", updatePosition, true);
		const popover = popoverRef.current;
		const resizeObserver =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(updatePosition)
				: null;
		if (popover && resizeObserver) resizeObserver.observe(popover);
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", updatePosition);
			document.removeEventListener("scroll", updatePosition, true);
			resizeObserver?.disconnect();
		};
	}, [open, variant, align]);

	const close = () => {
		onOpenChange(false);
		triggerRef.current?.focus();
	};

	const choose = (id: string) => {
		onSelect(id);
		if (!multiple) close();
	};

	const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Escape") {
			// The picker only closes itself and restores focus. Owners with their
			// own Escape handling (a dialog, say) must check whether a picker is
			// open before acting — this does not stop the event reaching them.
			close();
			return;
		}
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			if (filtered.length === 0) return;
			const step = e.key === "ArrowDown" ? 1 : -1;
			setActive((i) => (i + step + filtered.length) % filtered.length);
			return;
		}
		if (e.key === "Enter") {
			// Keeps Cmd+Enter from submitting the form behind an open picker.
			e.preventDefault();
			e.stopPropagation();
			const option = filtered[active];
			if (option) choose(option.id);
			return;
		}
		if (/^[1-9]$/.test(e.key) && query === "") {
			const option = filtered[Number(e.key) - 1];
			if (option) {
				e.preventDefault();
				choose(option.id);
			}
		}
	};

	const chosen = value !== undefined;
	const inline = variant === "inline";
	const compact = size === "compact";
	const isRow = size === "row";
	const popoverPanelClassName =
		"w-60 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-[0_8px_24px_rgba(23,42,62,0.12)]";

	const popoverPanel = (
		<TrackerPropertyPickerPanel
			query={query}
			onQueryChange={(next) => {
				setQuery(next);
				setActive(0);
			}}
			onKeyDown={onKeyDown}
			searchLabel={searchPlaceholder}
			listLabel={placeholder}
			listboxId={listboxId}
			options={filtered}
			multiple={multiple}
			active={active}
			onActiveChange={setActive}
			onChoose={choose}
		/>
	);

	return (
		<div ref={rootRef} className="relative">
			<button
				ref={triggerRef}
				type="button"
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-label={triggerLabel}
				aria-description={triggerTitle}
				title={triggerTitle ?? (inline || isRow ? triggerLabel : undefined)}
				onClick={() => onOpenChange(!open)}
				className={
					inline
						? `flex size-6 items-center justify-center rounded-md transition-colors any-pointer-coarse:size-11 hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 ${
								open ? "bg-neutral-200" : ""
							}`
						: compact
							? `inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-1.5 py-0.5 text-neutral-600 text-xs transition-colors any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${open ? "border-primary-600 shadow-[0_0_0_3px_oklch(55%_0.171_290_/_0.12)]" : ""}`
							: isRow
								? `inline-flex w-full min-w-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs transition-colors any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
										chosen
											? "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
											: "text-neutral-600 hover:bg-neutral-100"
									} ${open ? "shadow-[0_0_0_2px_oklch(55%_0.171_290_/_0.35)]" : ""}`
								: `inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-sm transition-colors any-pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
										chosen
											? "border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50"
											: "border-neutral-200 bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
									} ${open ? "border-primary-600 shadow-[0_0_0_3px_oklch(55%_0.171_290_/_0.12)]" : ""}`
				}
			>
				{icon}
				{!inline && !iconOnly && (
					<span
						className={isRow ? "min-w-0 flex-1 truncate" : "max-w-40 truncate"}
					>
						{value ?? emptyText}
					</span>
				)}
			</button>

			{open &&
				(inline ? (
					createPortal(
						<div
							ref={popoverRef}
							style={{
								position: "fixed",
								top: popoverCoords?.top ?? 0,
								left: popoverCoords?.left ?? 0,
								zIndex: 50,
								visibility: popoverPositioned ? "visible" : "hidden",
							}}
							className={popoverPanelClassName}
						>
							{popoverPanel}
						</div>,
						document.body,
					)
				) : (
					<div
						className={`absolute top-full z-50 mt-1.5 ${popoverPanelClassName} ${
							align === "right" ? "right-0" : "left-0"
						}`}
					>
						{popoverPanel}
					</div>
				))}
		</div>
	);
}
