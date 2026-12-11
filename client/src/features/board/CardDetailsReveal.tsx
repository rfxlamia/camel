import { useDndContext } from "@dnd-kit/core";
import { PanelRightOpen } from "lucide-react";
import {
	type PointerEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { CardInlineEditFrame } from "./CardInlineEditFrame";

/** How long the pointer must rest on a card before the row slides out. */
export const CARD_DETAILS_HOVER_MS = 1000;
/** Grace before collapsing, so brushing the card edge doesn't flicker. */
export const CARD_DETAILS_LEAVE_MS = 150;

/**
 * Hover intent for a board card's "Open details" row. Only a resting mouse
 * or pen reveals it, never while any card is being dragged, so swiping the
 * board stays light. A press collapses it at once (no animation) so the
 * drag measures the card at its normal height.
 */
export function useCardDetailsHover() {
	const { active } = useDndContext();
	const dragging = active !== null;
	const [revealed, setRevealed] = useState(false);
	const [instant, setInstant] = useState(false);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const cardRef = useRef<HTMLElement | null>(null);

	const clearTimer = useCallback(() => {
		if (timerRef.current !== null) clearTimeout(timerRef.current);
		timerRef.current = null;
	}, []);

	useEffect(() => clearTimer, [clearTimer]);

	useEffect(() => {
		if (!dragging) return;
		clearTimer();
		setInstant(true);
		setRevealed(false);
	}, [dragging, clearTimer]);

	const onPointerEnter = (event: PointerEvent) => {
		if (event.pointerType === "touch" || dragging) return;
		cardRef.current = event.currentTarget as HTMLElement;
		clearTimer();
		setInstant(false);
		timerRef.current = setTimeout(() => {
			timerRef.current = null;
			if (isCardIdle(cardRef.current)) setRevealed(true);
		}, CARD_DETAILS_HOVER_MS);
	};

	const onPointerLeave = () => {
		clearTimer();
		setInstant(false);
		timerRef.current = setTimeout(() => {
			timerRef.current = null;
			setRevealed(false);
		}, CARD_DETAILS_LEAVE_MS);
	};

	const collapseNow = () => {
		clearTimer();
		setInstant(true);
		setRevealed(false);
	};

	/**
	 * Any press or key inside the card (a chip, the body, a keyboard drag)
	 * hides the row at once; the row's own button is left alone so its click
	 * still lands. Use in the capture phase: chip frames stop bubbling.
	 */
	const collapseOnAction = (event: { target: EventTarget | null }) => {
		const target = event.target as Element | null;
		if (target?.closest?.("[data-card-details-reveal]")) return;
		collapseNow();
	};

	return {
		revealed,
		instant,
		onPointerEnter,
		onPointerLeave,
		collapseNow,
		collapseOnAction,
	};
}

/**
 * True when nothing on the card is in use: no chip popover is open and no
 * text field in the card (like the checklist add field) has focus.
 */
function isCardIdle(card: HTMLElement | null): boolean {
	if (!card) return true;
	if (card.querySelector('[aria-expanded="true"]')) return false;
	const focused = document.activeElement;
	return !(
		focused &&
		card.contains(focused) &&
		focused.matches("input, textarea, select, [contenteditable]")
	);
}

/**
 * The card's bottom row: a divider and an "Open details" button that slides
 * out of the card. It stays in the tab order while collapsed and opens when
 * the button has keyboard focus; on devices without hover it stays open.
 */
export function CardDetailsReveal({
	title,
	revealed,
	instant,
	onOpen,
}: {
	title: string;
	revealed: boolean;
	instant: boolean;
	onOpen: () => void;
}) {
	return (
		<div
			data-testid="card-details-reveal"
			data-card-details-reveal=""
			data-revealed={revealed || undefined}
			className={`-mr-3 -ml-3.5 grid has-[:focus-visible]:grid-rows-[1fr] [@media(hover:none)]:grid-rows-[1fr] ${
				revealed ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
			} ${
				instant
					? "transition-none"
					: "transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
			}`}
		>
			<div className="min-h-0 overflow-hidden">
				<CardInlineEditFrame className="mt-2 flex border-neutral-200 border-t px-1.5 pt-1">
					<button
						type="button"
						aria-label={`Open details for ${title}`}
						onClick={onOpen}
						className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-neutral-600 text-sm transition-colors hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 any-pointer-coarse:min-h-11"
					>
						<PanelRightOpen size={14} aria-hidden />
						Open details
					</button>
				</CardInlineEditFrame>
			</div>
		</div>
	);
}
