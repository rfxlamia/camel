// Shared auto-mock for the `../api` module in component and page tests.
//
// Usage in a test file:
//   vi.mock("../api", async () =>
//     (await import("../shared/apiMock.test-support")).apiModuleMock(),
//   );
//   import { apiMock } from "../shared/apiMock.test-support";
//   apiMock.listWorkItems.mockResolvedValue([...]);
//
// Every api method is a lazily created, stable `vi.fn()` (returns undefined
// until stubbed). `ApiError` is the real class, so `instanceof` checks work
// both for code importing it from `../api` and from `shared/apiRequest`.
import { type Mock, vi } from "vitest";
import type { api } from "../api";
import { ApiError } from "./apiRequest";

export type ApiMock = { [K in keyof typeof api]: Mock };

const METHOD_NAME = /^[a-z]\w*$/;
const NON_METHOD_NAMES = new Set([
	"then",
	"toJSON",
	"constructor",
	"nodeType",
	"asymmetricMatch",
]);

const fns = new Map<string, Mock>();

export const apiMock = new Proxy({} as ApiMock, {
	get(_target, prop) {
		if (typeof prop !== "string") return undefined;
		if (!METHOD_NAME.test(prop) || NON_METHOD_NAMES.has(prop)) return undefined;
		let fn = fns.get(prop);
		if (!fn) {
			fn = vi.fn();
			fns.set(prop, fn);
		}
		return fn;
	},
});

/** Clears calls and implementations of every api mock created so far. */
export function resetApiMock(): void {
	for (const fn of fns.values()) fn.mockReset();
}

/** Module factory for `vi.mock("../api", ...)`. */
export function apiModuleMock(): { api: ApiMock; ApiError: typeof ApiError } {
	return { api: apiMock, ApiError };
}
