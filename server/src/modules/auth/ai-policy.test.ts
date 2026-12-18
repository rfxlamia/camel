import { expect, test } from "vitest";
import { grant, permission } from "./ai-policy.js";

test("deny unrelated endpoints and mismatched methods", () => {
	for (const path of [
		"/settings",
		"/cards/1/move",
		"/cards/1/../2",
		"/cards/1?x",
		"/members/1",
		"/ai-tokens",
	])
		expect(permission("DELETE", path)).toBeUndefined();
});
test("distinguish operations", () => {
	expect(permission("POST", "/cards/1/move")).toBe("tasks:move");
	expect(permission("PATCH", "/cards/1")).toBe("tasks:update");
	expect(permission("POST", "/cards")).toBe("tasks:create");
	expect(permission("GET", "/board")).toBe("tasks:read");
	expect(permission("POST", "/cards/2/comments")).toBe("comments:write");
	expect(permission("DELETE", "/cards/2")).toBe("tasks:delete");
});
test("reject invalid grants", () => {
	for (const scopes of [[], ["admin"], ["tasks:read", "*"]])
		expect(grant.safeParse({ name: "AI", days: 30, scopes }).success).toBe(
			false,
		);
	expect(
		grant.safeParse({ name: "AI", days: 3650, scopes: ["tasks:read"] }).success,
	).toBe(false);
});
