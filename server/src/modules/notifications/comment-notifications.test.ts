import { describe, expect, it } from "vitest";
import { parseMentions } from "./comment-notifications.js";

describe("parseMentions", () => {
	it("reads names without trailing punctuation, lowercased", () => {
		expect(parseMentions("Thanks @Bob.")).toEqual(["bob"]);
		expect(parseMentions("@bob- see this")).toEqual(["bob"]);
		expect(parseMentions("@alice,@carol_2 hi")).toEqual(["alice", "carol_2"]);
	});
	it("collapses duplicates", () => {
		expect(parseMentions("@bob and @BOB again")).toEqual(["bob"]);
	});
	it("ignores email addresses and bare @", () => {
		expect(parseMentions("mail a@b.com or @ alone")).toEqual([]);
	});
});
