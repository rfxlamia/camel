import { describe, expect, it } from "vitest";
import type { Card } from "./boardTypes";
import {
	type CardDraft,
	draftFromCard,
	draftPatch,
	isDraftDirty,
} from "./contextPanelDraft";

const base: CardDraft = {
	title: "Plan",
	description: "",
	assigneeIds: [1, 2],
	dueDate: "2026-12-10",
	startDate: null,
	priorityId: null,
	labelIds: [3, 4],
	projectId: null,
	phaseId: null,
};

describe("draftFromCard", () => {
	it("reads the editable fields and taxonomy from a card", () => {
		const card = {
			title: "Plan",
			description: "",
			assignees: [
				{ id: 1, username: "a", displayName: "A" },
				{ id: 2, username: "b", displayName: "B" },
			],
			dueDate: "2026-12-10",
			labels: [{ id: 3 }, { id: 4 }],
		} as unknown as Card;
		expect(draftFromCard(card)).toStrictEqual(base);
		expect(
			draftFromCard({ ...card, startDate: "2026-12-08" } as Card).startDate,
		).toBe("2026-12-08");
	});
});

describe("isDraftDirty", () => {
	it("is clean for the same values, ignoring id order", () => {
		expect(
			isDraftDirty({ ...base, assigneeIds: [2, 1], labelIds: [4, 3] }, base),
		).toBe(false);
	});

	it("is dirty when any field changes", () => {
		expect(isDraftDirty({ ...base, title: "Plan 2" }, base)).toBe(true);
		expect(isDraftDirty({ ...base, dueDate: null }, base)).toBe(true);
		expect(isDraftDirty({ ...base, assigneeIds: [1] }, base)).toBe(true);
		expect(isDraftDirty({ ...base, labelIds: [3] }, base)).toBe(true);
		expect(isDraftDirty({ ...base, phaseId: 9 }, base)).toBe(true);
		expect(isDraftDirty({ ...base, startDate: "2026-12-08" }, base)).toBe(true);
	});
});

describe("draftPatch", () => {
	it("holds only changed fields, keeping null clears and the draft's order", () => {
		expect(draftPatch(base, base)).toStrictEqual({});
		expect(
			draftPatch(
				{ ...base, dueDate: null, labelIds: [4], priorityId: 5 },
				base,
			),
		).toStrictEqual({ dueDate: null, labelIds: [4], priorityId: 5 });
		expect(draftPatch({ ...base, assigneeIds: [2, 1, 7] }, base)).toStrictEqual(
			{
				assigneeIds: [2, 1, 7],
			},
		);
	});

	it("sends a changed or cleared start date, and omits an unchanged one", () => {
		expect(
			draftPatch({ ...base, startDate: "2026-12-08" }, base),
		).toStrictEqual({ startDate: "2026-12-08" });
		const dated = { ...base, startDate: "2026-12-08" };
		expect(draftPatch({ ...dated, startDate: null }, dated)).toStrictEqual({
			startDate: null,
		});
		expect(draftPatch(dated, dated)).toStrictEqual({});
	});
});
