import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	CARD_DETAILS_HOVER_MS,
	CARD_DETAILS_LEAVE_MS,
	CardDetailsReveal,
	useCardDetailsHover,
} from "./CardDetailsReveal";

const dnd = vi.hoisted(() => ({ active: null as unknown }));

vi.mock("@dnd-kit/core", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@dnd-kit/core")>();
	return { ...actual, useDndContext: () => ({ active: dnd.active }) };
});

function Harness({
	onOpen = vi.fn(),
	onCardPointerDown = vi.fn(),
}: {
	onOpen?: () => void;
	onCardPointerDown?: () => void;
}) {
	const details = useCardDetailsHover();
	return (
		<div
			data-testid="card"
			onPointerEnter={details.onPointerEnter}
			onPointerLeave={details.onPointerLeave}
			onPointerDown={() => {
				onCardPointerDown();
				details.collapseNow();
			}}
		>
			<CardDetailsReveal
				title="Ship it"
				revealed={details.revealed}
				instant={details.instant}
				onOpen={onOpen}
			/>
		</div>
	);
}

const reveal = () => screen.getByTestId("card-details-reveal");
const isRevealed = () => reveal().dataset.revealed === "true";
const enter = (pointerType = "mouse") =>
	fireEvent.pointerEnter(screen.getByTestId("card"), { pointerType });
const advance = (ms: number) =>
	act(() => {
		vi.advanceTimersByTime(ms);
	});

describe("CardDetailsReveal", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		dnd.active = null;
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("slides out only after the pointer rests for 1.5s", () => {
		render(<Harness />);
		enter();
		advance(CARD_DETAILS_HOVER_MS - 1);
		expect(isRevealed()).toBe(false);
		advance(1);
		expect(isRevealed()).toBe(true);
		expect(reveal().className).toContain("grid-rows-[1fr]");
	});

	it("cancels when the pointer leaves early", () => {
		render(<Harness />);
		enter();
		advance(800);
		fireEvent.pointerLeave(screen.getByTestId("card"));
		advance(CARD_DETAILS_HOVER_MS);
		expect(isRevealed()).toBe(false);
	});

	it("collapses shortly after the pointer leaves", () => {
		render(<Harness />);
		enter();
		advance(CARD_DETAILS_HOVER_MS);
		fireEvent.pointerLeave(screen.getByTestId("card"));
		advance(CARD_DETAILS_LEAVE_MS - 1);
		expect(isRevealed()).toBe(true);
		advance(1);
		expect(isRevealed()).toBe(false);
	});

	it("collapses at once, without animation, when the card is pressed", () => {
		render(<Harness />);
		enter();
		advance(CARD_DETAILS_HOVER_MS);
		fireEvent.pointerDown(screen.getByTestId("card"));
		expect(isRevealed()).toBe(false);
		expect(reveal().className).toContain("transition-none");
		expect(reveal().className).not.toContain("duration-200");
	});

	it("ignores touch", () => {
		render(<Harness />);
		enter("touch");
		advance(CARD_DETAILS_HOVER_MS);
		expect(isRevealed()).toBe(false);
	});

	it("never reveals while a card is being dragged", () => {
		dnd.active = { id: "card-9" };
		render(<Harness />);
		enter();
		advance(CARD_DETAILS_HOVER_MS);
		expect(isRevealed()).toBe(false);
	});

	it("clears its timer on unmount", () => {
		const view = render(<Harness />);
		enter();
		view.unmount();
		expect(vi.getTimerCount()).toBe(0);
	});

	it("opens the details without reaching the card", () => {
		const onOpen = vi.fn();
		const onCardPointerDown = vi.fn();
		render(<Harness onOpen={onOpen} onCardPointerDown={onCardPointerDown} />);
		const button = screen.getByRole("button", {
			name: "Open details for Ship it",
		});
		fireEvent.pointerDown(button);
		fireEvent.click(button);
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(onCardPointerDown).not.toHaveBeenCalled();
	});

	it("opens for keyboard focus and stays open without hover", () => {
		render(<Harness />);
		expect(reveal().className).toContain(
			"has-[:focus-visible]:grid-rows-[1fr]",
		);
		expect(reveal().className).toContain(
			"[@media(hover:none)]:grid-rows-[1fr]",
		);
	});
});
