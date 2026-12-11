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
export const CARD_DETAILS_HOVER_MS = 1500;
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
		clearTimer();
		setInstant(false);
		timerRef.current = setTimeout(() => {
			timerRef.current = null;
			setRevealed(true);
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

	return { revealed, instant, onPointerEnter, onPointerLeave, collapseNow };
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
			data-revealed={revealed || undefined}
			className={`grid has-[:focus-visible]:grid-rows-[1fr] [@media(hover:none)]:grid-rows-[1fr] ${
				revealed ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
			} ${
				instant
					? "transition-none"
					: "transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
			}`}
		>
			<div className="min-h-0 overflow-hidden">
				<CardInlineEditFrame className="-mr-3 -mb-2.5 -ml-3.5 mt-2.5 flex border-neutral-200 border-t">
					<button
						type="button"
						aria-label={`Open details for ${title}`}
						onClick={onOpen}
						className="flex w-full cursor-pointer items-center gap-1.5 rounded-b-lg px-3.5 py-1.5 text-left text-neutral-600 text-sm transition-colors hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 any-pointer-coarse:min-h-11"
					>
						<PanelRightOpen size={14} aria-hidden />
						Open details
					</button>
				</CardInlineEditFrame>
			</div>
		</div>
	);
}
