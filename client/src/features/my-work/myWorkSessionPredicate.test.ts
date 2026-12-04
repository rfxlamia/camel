import { describe, expect, it } from "vitest";
import { isSessionError } from "./myWorkSessionPredicate";

describe("isSessionError", () => {
	it("matches status 401", () => {
		expect(isSessionError({ status: 401 })).toBe(true);
	});

	it.each([
		"unauthorized",
		"auth_required",
		"session_expired",
		"not_authenticated",
	])("matches code %s", (code) => {
		expect(isSessionError({ code })).toBe(true);
	});

	it("rejects other statuses, codes and non-objects", () => {
		expect(isSessionError({ status: 403 })).toBe(false);
		expect(isSessionError({ status: 404, code: "not_found" })).toBe(false);
		expect(isSessionError(null)).toBe(false);
		expect(isSessionError("unauthorized")).toBe(false);
		expect(isSessionError(undefined)).toBe(false);
	});
});
