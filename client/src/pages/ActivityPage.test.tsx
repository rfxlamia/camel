// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { ActivityEvent } from "../types";

vi.mock("../features/board", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/board")>()),
	useBoard: vi.fn(),
}));

import { describeEvent } from "./ActivityPage";

function makeEvent(patch: Partial<ActivityEvent>): ActivityEvent {
	return {
		id: 1,
		type: "move",
		cardId: 5,
		cardTitle: "Screenshot card",
		fromColumn: null,
		toColumn: null,
		actor: { username: "sinta", displayName: "Sinta" },
		createdAt: "2026-06-11T00:00:00.000Z",
		...patch,
	};
}

describe("describeEvent comment activity (#237)", () => {
	it("describes comment_added with the card title", () => {
		expect(describeEvent(makeEvent({ type: "comment_added" }))).toBe(
			"commented on “Screenshot card”",
		);
	});
});

describe("describeEvent GitHub repo activity (#269)", () => {
	it("describes connecting and disconnecting a repository", () => {
		const base = { cardId: null, cardTitle: null };
		expect(
			describeEvent(makeEvent({ ...base, type: "github_repo_connected" })),
		).toBe("connected a GitHub repository");
		expect(
			describeEvent(makeEvent({ ...base, type: "github_repo_disconnected" })),
		).toBe("disconnected the GitHub repository");
	});
});

describe("describeEvent names what changed (#526)", () => {
	it("does not call a Linear ticket a card", () => {
		const type = "linear_ticket_created";
		expect(
			describeEvent(makeEvent({ type, cardId: null, cardTitle: null })),
		).toBe("created a Linear ticket");
		expect(describeEvent(makeEvent({ type }))).toBe(
			"created a Linear ticket from “Screenshot card”",
		);
	});

	it("describes a reorder with its column", () => {
		expect(
			describeEvent(
				makeEvent({ type: "reorder", fromColumn: "Doing", toColumn: "Doing" }),
			),
		).toBe("reordered “Screenshot card” in Doing");
		expect(describeEvent(makeEvent({ type: "reorder" }))).toBe(
			"reordered “Screenshot card”",
		);
	});

	it.each([
		["checklist_item_added", "added a checklist item to"],
		["checklist_item_renamed", "renamed a checklist item on"],
		["checklist_item_checked", "checked off a checklist item on"],
		["checklist_item_unchecked", "unchecked a checklist item on"],
		["checklist_item_removed", "removed a checklist item from"],
	] as const)("describes %s", (type, text) => {
		expect(describeEvent(makeEvent({ type }))).toBe(
			`${text} “Screenshot card”`,
		);
	});
});

describe("describeEvent attachment activity", () => {
	it("describes attachment_added with card title and no image markup", () => {
		const event = makeEvent({
			type: "attachment_added",
			payload: {
				attachmentId: 9,
				mimeType: "image/png",
				createdAt: "2026-09-05T10:00:00.000Z",
			},
		});
		const description = describeEvent(event);
		expect(description).toBe("added an image to “Screenshot card”");
		expect(description).not.toMatch(/<img|thumbnail|\.png/i);
	});

	it("describes attachment_removed with card title and no image markup", () => {
		const event = makeEvent({
			type: "attachment_removed",
			payload: {
				attachmentId: 9,
				mimeType: "image/png",
				createdAt: "2026-09-05T10:00:00.000Z",
			},
		});
		const description = describeEvent(event);
		expect(description).toBe("removed an image from “Screenshot card”");
		expect(description).not.toMatch(/<img|thumbnail|\.png/i);
	});

	it("falls back to a card label when cardTitle is missing", () => {
		const event = makeEvent({
			type: "attachment_added",
			cardTitle: null,
			payload: {
				attachmentId: 9,
				mimeType: "image/jpeg",
				createdAt: "2026-09-05T10:00:00.000Z",
			},
		});
		expect(describeEvent(event)).toBe("added an image to a card");
	});
});
