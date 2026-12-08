import { describe, expect, it } from "vitest";
import {
	createChecklistItemBody,
	patchChecklistItemBody,
} from "./checklist-schemas.js";

describe("createChecklistItemBody", () => {
	it("trims the title", () => {
		expect(createChecklistItemBody.parse({ title: "  Buy milk " })).toEqual({
			title: "Buy milk",
		});
	});
	it.each([
		[{ title: "" }],
		[{ title: "   " }],
		[{ title: "x".repeat(501) }],
		[{}],
		[{ title: 1 }],
	])("rejects %j", (input) => {
		expect(createChecklistItemBody.safeParse(input).success).toBe(false);
	});
});

describe("patchChecklistItemBody", () => {
	it("accepts done, title or both", () => {
		expect(patchChecklistItemBody.parse({ done: true })).toEqual({
			done: true,
		});
		expect(patchChecklistItemBody.parse({ title: " New " })).toEqual({
			title: "New",
		});
		expect(patchChecklistItemBody.parse({ done: false, title: "x" })).toEqual({
			done: false,
			title: "x",
		});
	});
	it.each([
		[{}],
		[{ done: "yes" }],
		[{ title: "   " }],
		[{ title: "x".repeat(501) }],
		[{ done: true, extra: 1 }],
	])("rejects %j", (input) => {
		expect(patchChecklistItemBody.safeParse(input).success).toBe(false);
	});
});
