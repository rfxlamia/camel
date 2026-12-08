import { describe, expect, it } from "vitest";
import { activeMention, insertMention, matchMembers } from "./mentionQuery";

const sinta = { userId: 1, username: "sinta", displayName: "Sinta Dewi" };
const budi = { userId: 2, username: "budi", displayName: "Budi Santoso" };
const ayu = { userId: 3, username: "ayu_s", displayName: "Ayu" };

describe("activeMention", () => {
	it("finds the token right before the caret", () => {
		expect(activeMention("@si", 3)).toEqual({ start: 0, query: "si" });
		expect(activeMention("hi @", 4)).toEqual({ start: 3, query: "" });
		expect(activeMention("hi @si there", 6)).toEqual({ start: 3, query: "si" });
	});

	it("ignores emails, double @ and finished tokens", () => {
		expect(activeMention("a@b", 3)).toBe(null);
		expect(activeMention("@@x", 3)).toBe(null);
		expect(activeMention("@sinta ", 7)).toBe(null);
		expect(activeMention("no mention", 10)).toBe(null);
	});
});

describe("matchMembers", () => {
	it("matches username prefix or display name, username matches first", () => {
		expect(
			matchMembers([sinta, budi, ayu], "san").map((m) => m.username),
		).toEqual(["budi"]);
		expect(matchMembers([budi, sinta], "S").map((m) => m.username)).toEqual([
			"sinta",
			"budi",
		]);
	});

	it("lists the first members for an empty query, up to the limit", () => {
		expect(matchMembers([sinta, budi, ayu], "", 2)).toEqual([sinta, budi]);
		expect(matchMembers([sinta], "zz")).toEqual([]);
	});
});

describe("insertMention", () => {
	it("replaces the token with @username and a space, caret after it", () => {
		expect(
			insertMention("hi @si there", { start: 3, query: "si" }, "sinta"),
		).toEqual({ text: "hi @sinta  there", caret: 10 });
		expect(insertMention("@", { start: 0, query: "" }, "budi")).toEqual({
			text: "@budi ",
			caret: 6,
		});
	});
});
