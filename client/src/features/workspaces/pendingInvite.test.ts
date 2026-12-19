import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearPendingInvite,
	peekPendingInvite,
	savePendingInvite,
} from "./pendingInvite";

const TOKEN = "a".repeat(43);

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe("pending invite", () => {
	it("round-trips a valid token and clears it", () => {
		savePendingInvite(TOKEN);
		expect(peekPendingInvite()).toBe(TOKEN);
		expect(peekPendingInvite()).toBe(TOKEN);
		clearPendingInvite();
		expect(peekPendingInvite()).toBeNull();
	});

	it("keeps the last token when two links are opened", () => {
		savePendingInvite(TOKEN);
		savePendingInvite("b".repeat(43));
		expect(peekPendingInvite()).toBe("b".repeat(43));
	});

	it("ignores tokens of the wrong shape, on save and on read", () => {
		savePendingInvite("../evil");
		expect(peekPendingInvite()).toBeNull();
		localStorage.setItem(
			"camel.pendingInvite",
			JSON.stringify({ token: "../evil", savedAt: Date.now() }),
		);
		expect(peekPendingInvite()).toBeNull();
		localStorage.setItem("camel.pendingInvite", "not json");
		expect(peekPendingInvite()).toBeNull();
	});

	it("expires after two hours", () => {
		vi.useFakeTimers();
		savePendingInvite(TOKEN);
		vi.advanceTimersByTime(2 * 60 * 60 * 1000);
		expect(peekPendingInvite()).toBe(TOKEN);
		vi.advanceTimersByTime(1000);
		expect(peekPendingInvite()).toBeNull();
		expect(localStorage.getItem("camel.pendingInvite")).toBeNull();
	});

	it("does not throw when storage is unavailable", () => {
		const denied = () => {
			throw new Error("denied");
		};
		vi.stubGlobal("localStorage", {
			getItem: denied,
			setItem: denied,
			removeItem: denied,
		});
		try {
			expect(() => savePendingInvite(TOKEN)).not.toThrow();
			expect(() => clearPendingInvite()).not.toThrow();
			expect(peekPendingInvite()).toBeNull();
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
