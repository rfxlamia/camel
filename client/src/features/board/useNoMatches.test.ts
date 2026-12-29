import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import type { Card, Column } from "../../types";
import { useNoMatches } from "./useNoMatches";

const card = (id: number, over: Partial<Card> = {}) =>
	({ id, title: `Card ${id}`, ...over }) as Card;

const column = (...cards: Card[]) => ({ id: 1, cards }) as Column;

// A workspace card (1) and a card of a project with its own columns (2).
const noMatches = (
	boardViewMode: "board" | "timeline",
	matchingId: number | null,
	columns = [column(card(1))],
	guests = [card(2)],
) =>
	renderHook(() =>
		useNoMatches({
			columns,
			cardFilter: ({ id }) => id === matchingId,
			unplaced: [],
			visibleUnplaced: [],
			guests,
			boardViewMode,
		}),
	).result.current;

it.each([
	"board",
	"timeline",
] as const)("sees a match among the cards of customized projects on the %s (#606)", (view) => {
	expect(noMatches(view, 2)).toBe(false);
});

it.each([
	"board",
	"timeline",
] as const)("says so when the filter hides every card on the %s", (view) => {
	expect(noMatches(view, null)).toBe(true);
	expect(noMatches(view, null, [column()])).toBe(true);
});

it("does not count a customized project's Subtask, which the Timeline leaves out", () => {
	const subtask = card(2, { parent: { id: 1 } as Card["parent"] });
	expect(noMatches("timeline", 2, undefined, [subtask])).toBe(true);
	expect(noMatches("board", 2, undefined, [subtask])).toBe(false);
});
