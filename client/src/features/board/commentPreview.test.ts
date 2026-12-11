import { describe, expect, it } from "vitest";
import type { CardComment } from "../comments";
import type { CardCommentPreview } from "./boardTypes";
import { mergeCommentPreviews, previewFromComment } from "./commentPreview";

const preview = (id: number, createdAt: string): CardCommentPreview => ({
	id,
	body: `c${id}`,
	truncated: false,
	imageCount: 0,
	author: null,
	createdAt,
});

const comment = (overrides: Partial<CardComment> = {}): CardComment => ({
	id: 5,
	cardId: 41,
	body: "Hello",
	author: { id: 1, username: "rina", displayName: "Rina" },
	attachments: [],
	createdAt: "2026-12-12T10:00:00.000Z",
	...overrides,
});

describe("previewFromComment", () => {
	it("keeps a short body and counts the images", () => {
		const attachment = {
			id: 1,
			thumbnailUrl: "",
			originalUrl: "",
			downloadUrl: "",
			mimeType: "image/png",
			createdAt: "",
		};
		expect(
			previewFromComment(comment({ attachments: [attachment, attachment] })),
		).toEqual({
			id: 5,
			body: "Hello",
			truncated: false,
			imageCount: 2,
			author: { id: 1, username: "rina", displayName: "Rina" },
			createdAt: "2026-12-12T10:00:00.000Z",
		});
	});

	it("cuts a long body at 280 characters without splitting an emoji", () => {
		const body = `${"😀".repeat(279)}ab`;
		const result = previewFromComment(comment({ body }));
		expect(result.truncated).toBe(true);
		expect(Array.from(result.body)).toHaveLength(280);
		expect(result.body.endsWith("a")).toBe(true);
	});
});

describe("mergeCommentPreviews", () => {
	const t = (minute: number) =>
		`2026-12-12T10:${String(minute).padStart(2, "0")}:00.000Z`;

	it("adds a posted comment as the newest and drops the oldest", () => {
		const merged = mergeCommentPreviews(
			[preview(1, t(1)), preview(2, t(2))],
			[preview(3, t(3))],
		);
		expect(merged.map((c) => c.id)).toEqual([2, 3]);
	});

	it("does not show a posted comment twice once the board has it", () => {
		const merged = mergeCommentPreviews(
			[preview(2, t(2)), preview(3, t(3))],
			[preview(3, t(3))],
		);
		expect(merged.map((c) => c.id)).toEqual([2, 3]);
	});

	it("orders same-time comments by id", () => {
		const merged = mergeCommentPreviews([preview(4, t(1))], [preview(3, t(1))]);
		expect(merged.map((c) => c.id)).toEqual([3, 4]);
	});
});
