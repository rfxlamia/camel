// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	buildDraftPatch,
	overtakeDraft,
	resolvePropertyPatch,
	scheduleEnd,
	stillOvertaken,
	trackerEventKey,
} from "./trackerDetailPatch";
import type { WorkItem } from "./trackerTypes";

const item = {
	id: 5,
	key: "TRK-5",
	version: 3,
	startDate: "2026-01-01",
	endDate: null,
	assignees: [{ id: 1 }, { id: 2 }],
	labels: [{ id: 9 }],
} as unknown as WorkItem;

describe("trackerEventKey", () => {
	it("matches on payload key when present", () => {
		expect(
			trackerEventKey(
				{ type: "card.updated", payload: { key: "TRK-5" } },
				"TRK-5",
				5,
				"tracker",
			),
		).toBe(true);
		expect(
			trackerEventKey(
				{
					type: "tracker.updated",
					payload: { key: "TRK-6" },
					trackerItemId: 5,
				},
				"TRK-5",
				5,
				"tracker",
			),
		).toBe(false);
	});

	it("falls back to the tracker item id for tracker-sourced items only", () => {
		const event = { type: "tracker.updated", trackerItemId: 5 };
		expect(trackerEventKey(event, "TRK-5", 5, "tracker")).toBe(true);
		expect(trackerEventKey(event, "TRK-5", 5, "board")).toBe(false);
		expect(trackerEventKey({ type: "x" }, "TRK-5", 5, "tracker")).toBe(false);
	});
});

describe("resolvePropertyPatch", () => {
	it("expands toggles into id lists and keeps other fields", () => {
		expect(
			resolvePropertyPatch(
				{ assigneeToggle: 2, labelToggle: 4, priorityId: 7 },
				item,
			),
		).toEqual({ priorityId: 7, assigneeIds: [1], labelIds: [9, 4] });
	});
});

describe("buildDraftPatch", () => {
	it("always sends title, description, version; dates only when changed", () => {
		expect(
			buildDraftPatch(
				{
					title: "T",
					description: "D",
					startDate: "2026-01-01",
					endDate: "",
				},
				item,
			),
		).toEqual({ title: "T", description: "D", version: 3 });
		expect(
			buildDraftPatch(
				{ title: "T", description: "", startDate: "", endDate: "2026-02-01" },
				item,
			),
		).toEqual({
			title: "T",
			description: "",
			version: 3,
			startDate: null,
			endDate: "2026-02-01",
		});
	});
});

describe("buildDraftPatch for a board card (#266)", () => {
	const card = {
		...item,
		source: "board",
		startDate: null,
		endDate: null,
		dueDate: "2026-12-11",
	} as unknown as WorkItem;

	it("treats the due date as the end of the schedule", () => {
		expect(scheduleEnd(card)).toBe("2026-12-11");
		expect(scheduleEnd(item)).toBe(null);
	});

	it("sends startDate and dueDate, never endDate, and only when changed", () => {
		expect(
			buildDraftPatch(
				{ title: "T", description: "", startDate: "", endDate: "2026-12-11" },
				card,
			),
		).toEqual({ title: "T", description: "", version: 3 });
		expect(
			buildDraftPatch(
				{
					title: "T",
					description: "",
					startDate: "2026-12-07",
					endDate: "2026-12-11",
				},
				card,
			),
		).toEqual({
			title: "T",
			description: "",
			version: 3,
			startDate: "2026-12-07",
		});
		expect(
			buildDraftPatch(
				{ title: "T", description: "", startDate: "", endDate: "" },
				card,
			),
		).toEqual({ title: "T", description: "", version: 3, dueDate: null });
	});
});

describe("overtakeDraft", () => {
	const base = { ...item, title: "A", description: "old" } as WorkItem;
	const clean = {
		title: "A",
		description: "old",
		startDate: "2026-01-01",
		endDate: "",
	};
	const mine = { ...clean, description: "mine" };
	const theirs = { ...base, version: 4, description: "theirs" } as WorkItem;

	it("keeps the version before the first change of a drafted field", () => {
		const first = overtakeDraft(null, mine, base, theirs);
		expect(first).toEqual({ version: 3, fields: ["description"] });
		const later = { ...theirs, version: 5, title: "B" } as WorkItem;
		expect(overtakeDraft(first, mine, theirs, later)?.version).toBe(3);
	});

	it("ignores clean fields, other fields and the same text", () => {
		expect(overtakeDraft(null, clean, base, theirs)).toBeNull();
		expect(
			overtakeDraft(null, { ...clean, title: "Mine" }, base, theirs),
		).toBeNull();
		expect(
			overtakeDraft(null, { ...clean, description: "theirs" }, base, theirs),
		).toBeNull();
	});

	it("compares a board card's due date with the end field", () => {
		const card = { ...base, source: "board", dueDate: null } as WorkItem;
		const due = { ...card, version: 4, dueDate: "2026-02-02" } as WorkItem;
		const draft = { ...clean, endDate: "2026-03-03" };
		expect(overtakeDraft(null, draft, card, due)?.fields).toEqual(["endDate"]);
	});

	it("ends when the member takes the item's value", () => {
		const overtaken = overtakeDraft(null, mine, base, theirs);
		expect(stillOvertaken(overtaken, mine, theirs)).toBe(overtaken);
		expect(
			stillOvertaken(
				overtaken,
				{ ...clean, title: "Mine", description: "theirs" },
				theirs,
			),
		).toBeNull();
	});
});
