import { afterEach, describe, expect, it } from "vitest";
import { restoreJsdomWebStorage } from "./restoreJsdomWebStorage";

const KEYS = ["localStorage", "sessionStorage"] as const;
const jsdomWindow = (globalThis as unknown as { jsdom: { window: Window } })
	.jsdom.window;

describe("restoreJsdomWebStorage (issue #260)", () => {
	const saved = KEYS.map(
		(key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
	);

	afterEach(() => {
		for (const [key, descriptor] of saved) {
			if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		}
		jsdomWindow.localStorage.clear();
		jsdomWindow.sessionStorage.clear();
	});

	it("replaces Node 26's undefined Web Storage getters with jsdom's storage", () => {
		// Node 26 without --localstorage-file: an own getter that returns undefined.
		for (const key of KEYS) {
			Object.defineProperty(globalThis, key, {
				get: () => undefined,
				configurable: true,
				enumerable: true,
			});
		}
		expect(globalThis.localStorage).toBeUndefined();

		restoreJsdomWebStorage(globalThis, jsdomWindow);

		for (const key of KEYS) {
			const storage = globalThis[key];
			expect(storage).toBe(jsdomWindow[key]);
			expect(storage).toBeInstanceOf(Storage);
			storage.setItem("k", "v");
			expect(window[key].getItem("k")).toBe("v");
		}
	});

	it("replaces a non-jsdom storage so Storage.prototype spies still apply", () => {
		const foreign = { getItem: () => "node", setItem: () => undefined };
		const target = { localStorage: foreign, sessionStorage: foreign };

		restoreJsdomWebStorage(target, jsdomWindow);

		expect(target.localStorage).toBe(jsdomWindow.localStorage);
		expect(target.sessionStorage).toBe(jsdomWindow.sessionStorage);
	});
});
