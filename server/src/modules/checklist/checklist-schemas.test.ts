import { describe, expect, it } from "vitest";
import {
	createChecklistItemBody,
	deleteChecklistItemBody,
	patchChecklistItemBody,
} from "./checklist-schemas.js";

describe("createChecklistItemBody", () => {
	it("trims the title", () => {
		expect(
			createChecklistItemBody.parse({ title: "  Buy milk ", version: 3 }),
		).toEqual({ title: "Buy milk", version: 3 });
	});
	it.each([
		[{ title: "" }],
		[{ title: "   " }],
		[{ title: "x".repeat(501) }],
		[{}],
		[{ title: 1 }],
		[{ title: "ok" }],
		[{ title: "ok", version: 0 }],
		[{ title: "ok", version: 1.5 }],
		[{ title: "ok", version: "3" }],
	])("rejects %j", (input) => {
		expect(
			createChecklistItemBody.safeParse({ version: 1, ...input }).success &&
				createChecklistItemBody.safeParse(input).success,
		).toBe(false);
	});
});

describe("patchChecklistItemBody", () => {
	it("accepts done, title or both", () => {
		expect(patchChecklistItemBody.parse({ done: true, version: 2 })).toEqual({
			done: true,
			version: 2,
		});
		expect(
			patchChecklistItemBody.parse({ title: " New ", version: 2 }),
		).toEqual({ title: "New", version: 2 });
		expect(
			patchChecklistItemBody.parse({ done: false, title: "x", version: 2 }),
		).toEqual({ done: false, title: "x", version: 2 });
	});
	it.each([
		[{}],
		[{ done: "yes" }],
		[{ title: "   " }],
		[{ title: "x".repeat(501) }],
		[{ done: true, extra: 1 }],
	])("rejects %j", (input) => {
		expect(
			patchChecklistItemBody.safeParse({ version: 1, ...input }).success,
		).toBe(false);
	});
	it("requires the card version", () => {
		expect(patchChecklistItemBody.safeParse({ done: true }).success).toBe(
			false,
		);
	});
});

describe("deleteChecklistItemBody", () => {
	it("needs a positive integer version", () => {
		expect(deleteChecklistItemBody.parse({ version: 4 })).toEqual({
			version: 4,
		});
		for (const input of [
			{},
			{ version: 0 },
			{ version: -1 },
			{ version: 2.5 },
		]) {
			expect(deleteChecklistItemBody.safeParse(input).success).toBe(false);
		}
	});
});
