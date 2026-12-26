// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	type ColumnDeletionPreview,
	choicesIn,
	deletionResult,
	statusChange,
} from "./columnDeletion";

const card = (id: number, over = {}) => ({
	id,
	key: `VAN-${id}`,
	title: `Card ${id}`,
	type: "task" as const,
	canceled: false,
	holdsSubtasks: false,
	...over,
});

const preview: ColumnDeletionPreview = {
	token: "t",
	column: { id: 1, title: "Review", status: "In Progress" },
	cards: [card(1), card(2, { canceled: true }), card(3)],
	destinations: [
		{ id: 2, title: "Doing", status: "In Progress", isDone: false },
		{ id: 3, title: "Done", status: "Done", isDone: true },
	],
};

describe("choicesIn", () => {
	it("needs a destination only when a card is checked", () => {
		expect(choicesIn(preview, new Set(), null).ready).toBe(true);
		expect(choicesIn(preview, new Set([1]), null).ready).toBe(false);
		expect(choicesIn(preview, new Set([1]), 2).ready).toBe(true);
		// Gone since it was chosen.
		expect(choicesIn(preview, new Set([1]), 9).ready).toBe(false);
	});

	it("does not leave a Task with Subtasks unchecked", () => {
		const holding = {
			...preview,
			cards: [card(1, { holdsSubtasks: true })],
		};
		expect(choicesIn(holding, new Set(), 2).ready).toBe(false);
		expect(choicesIn(holding, new Set([1]), 2).ready).toBe(true);
	});

	it("does not leave a Task of an archived project unchecked", () => {
		const hidden = { ...preview, cards: [card(1, { archived: true })] };
		expect(choicesIn(hidden, new Set(), 2).ready).toBe(false);
		expect(choicesIn(hidden, new Set([1]), 2).ready).toBe(true);
	});

	it("drops checked cards that left the column", () => {
		expect(
			choicesIn(preview, new Set([3, 8]), 2).move.map(({ id }) => id),
		).toEqual([3]);
	});
});

describe("statusChange", () => {
	const [doing, done] = preview.destinations;

	it("is silent within a status and for canceled cards only", () => {
		expect(statusChange(preview, preview.cards, doing)).toBeNull();
		expect(statusChange(preview, [preview.cards[1]], done)).toBeNull();
		expect(statusChange(preview, preview.cards, undefined)).toBeNull();
	});

	it("names the change and the cards that stay canceled", () => {
		expect(statusChange(preview, preview.cards, done)).toBe(
			"2 cards change status from In Progress to Done. Canceled cards stay canceled.",
		);
		expect(statusChange(preview, [preview.cards[0]], done)).toBe(
			"1 card changes status from In Progress to Done.",
		);
	});
});

describe("deletionResult", () => {
	it("states what moves, what is deleted and that the column goes", () => {
		expect(
			deletionResult(
				preview,
				preview.cards.slice(0, 2),
				preview.destinations[0],
			),
		).toEqual([
			'2 cards move to "Doing".',
			"1 card is deleted, with its attachments.",
			'The column "Review" is deleted.',
		]);
		expect(deletionResult(preview, [], undefined)).toEqual([
			"3 cards are deleted, with their attachments.",
			'The column "Review" is deleted.',
		]);
	});
});
