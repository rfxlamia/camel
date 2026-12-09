import { describe, expect, it } from "vitest";
import { createCommentBody } from "./comments-schemas.js";

describe("createCommentBody", () => {
	it("trims the body", () => {
		expect(createCommentBody.parse({ body: "  hi  " })).toEqual({
			body: "hi",
			attachmentIds: [],
		});
	});
	it.each([
		[{ body: "" }],
		[{ body: "   " }],
		[{ body: "x".repeat(5001) }],
		[{}],
		[{ body: 3 }],
	])("rejects %j", (input) => {
		expect(createCommentBody.safeParse(input).success).toBe(false);
	});
	it("accepts 5000 characters", () => {
		expect(
			createCommentBody.safeParse({ body: "x".repeat(5000) }).success,
		).toBe(true);
	});
});

describe("createCommentBody attachmentIds", () => {
	it("accepts up to three distinct ids", () => {
		expect(
			createCommentBody.parse({ body: "x", attachmentIds: [4, 2, 9] }),
		).toEqual({ body: "x", attachmentIds: [4, 2, 9] });
	});
	it.each([
		[[0]],
		[[-1]],
		[[1.5]],
		[["3"]],
		[[1, 1]],
		[[1, 2, 3, 4]],
		["1"],
	])("rejects %j", (attachmentIds) => {
		expect(
			createCommentBody.safeParse({ body: "x", attachmentIds }).success,
		).toBe(false);
	});
});
