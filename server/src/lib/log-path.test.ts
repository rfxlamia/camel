import { describe, expect, it } from "vitest";
import { pathForLog } from "./log-path.js";

const T = "A1b2_-".padEnd(43, "x");

describe("pathForLog", () => {
	it("replaces a 43-char token segment wherever it sits", () => {
		expect(pathForLog(`/${T}`)).toBe("/:token");
		expect(pathForLog(`/invite-links/${T}/join`)).toBe(
			"/invite-links/:token/join",
		);
		expect(pathForLog(`/api/invite-links/${T}`)).toBe(
			"/api/invite-links/:token",
		);
		expect(pathForLog(`/${T}/`)).toBe("/:token/");
	});

	it("tolerates a missing path", () => {
		expect(pathForLog(undefined)).toBe("");
	});

	it("keeps other segments unchanged", () => {
		for (const p of [
			"/",
			"",
			"/workspaces/12/members",
			`/${"a".repeat(42)}`,
			`/${"a".repeat(44)}`,
			`/${"a".repeat(42)}.`,
		]) {
			expect(pathForLog(p)).toBe(p);
		}
	});
});
