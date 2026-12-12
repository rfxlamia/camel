// Node 26 exposes Web Storage on globalThis without a flag; with no
// --localstorage-file its `localStorage` is a getter returning undefined.
// Vitest's jsdom environment skips window keys already present on the global
// (its override list has "Storage" but not "localStorage"), so tests would see
// Node's undefined instead of jsdom's storage. Install jsdom's storage so tests
// always get it, whatever Node version or flags run them (issue #260).
const WEB_STORAGE_KEYS = ["localStorage", "sessionStorage"] as const;

export function restoreJsdomWebStorage(
	target: object,
	sourceWindow: Pick<Window, (typeof WEB_STORAGE_KEYS)[number]>,
): void {
	for (const key of WEB_STORAGE_KEYS) {
		Object.defineProperty(target, key, {
			value: sourceWindow[key],
			configurable: true,
			writable: true,
			enumerable: true,
		});
	}
}
