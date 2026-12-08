import { describe, expect, it } from "vitest";
import { createCommentBody } from "./comments-schemas.js";

describe("createCommentBody", () => {
	it("trims the body", () => {
		expect(createCommentBody.parse({ body: "  hi  " })).toEqual({ body: "hi" });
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
