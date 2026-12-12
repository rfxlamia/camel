// Shared auto-mock for the `../api` module in component and page tests.
//
// Usage in a test file:
//   vi.mock("../api", async () =>
//     (await import("../shared/apiMock.test-support")).apiModuleMock(),
//   );
//   import { apiMock } from "../shared/apiMock.test-support";
//   apiMock.listWorkItems.mockResolvedValue([...]);
//   apiMock.focus.getConfig.mockResolvedValue({ enabled: false });
//
// Every api method (also inside the `chat` / `focus` / `ticketIntake`
// namespaces) is a lazily created, stable `vi.fn()` that returns undefined
// until stubbed. `ApiError` is the real class, so `instanceof` checks work
// both for code importing it from `../api` and from `shared/apiRequest`.
import { type Mock, vi } from "vitest";
import type { api } from "../api";
import { ApiError } from "./apiRequest";

type Api = typeof api;
type NamespaceKey = {
	[K in keyof Api]: Api[K] extends (...args: never[]) => unknown ? never : K;
}[keyof Api];

export type ApiMock = {
	[K in keyof Api]: K extends NamespaceKey
		? { [J in keyof Api[K]]: Mock }
		: Mock;
};

// Typecheck fails here when a namespace is added to or removed from `api`.
const NAMESPACES: Record<NamespaceKey, true> = {
	chat: true,
	focus: true,
	ticketIntake: true,
};

const METHOD_NAME = /^[a-z]\w*$/;
const NON_METHOD_NAMES = new Set([
	"then",
	"toJSON",
	"constructor",
	"nodeType",
	"asymmetricMatch",
]);

const fns = new Map<string, Mock>();
const namespaces = new Map<string, object>();

function isMethodName(prop: string | symbol): prop is string {
	return (
		typeof prop === "string" &&
		METHOD_NAME.test(prop) &&
		!NON_METHOD_NAMES.has(prop)
	);
}

function fnFor(key: string): Mock {
	let fn = fns.get(key);
	if (!fn) {
		fn = vi.fn();
		fns.set(key, fn);
	}
	return fn;
}

function namespaceFor(name: string): object {
	let ns = namespaces.get(name);
	if (!ns) {
		ns = new Proxy(
			{},
			{
				get: (_target, prop) =>
					isMethodName(prop) ? fnFor(`${name}.${prop}`) : undefined,
			},
		);
		namespaces.set(name, ns);
	}
	return ns;
}

export const apiMock = new Proxy({} as ApiMock, {
	get(_target, prop) {
		if (!isMethodName(prop)) return undefined;
		if (Object.hasOwn(NAMESPACES, prop)) return namespaceFor(prop);
		return fnFor(prop);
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
