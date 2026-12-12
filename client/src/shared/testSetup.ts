import { restoreJsdomWebStorage } from "./restoreJsdomWebStorage";

// Vitest's jsdom environment exposes the JSDOM instance; suites that opt into
// `@vitest-environment node` have none and keep Node's globals.
const jsdomGlobal = (globalThis as { jsdom?: { window: Window } }).jsdom;
if (jsdomGlobal) restoreJsdomWebStorage(globalThis, jsdomGlobal.window);

// jsdom has no canvas backend. Lottie's SVG player nevertheless creates a
// one-pixel canvas at import time. Supply only that import-time 2D operation so
// real feature barrels can load without mocking their factories or UI exports.
if (typeof HTMLCanvasElement !== "undefined") {
	Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
		configurable: true,
		writable: true,
		value: (contextId: string) =>
			contextId === "2d"
				? {
						fillStyle: "",
						fillRect: () => {
							/* Import-time transparent pixel; no rendering in jsdom. */
						},
					}
				: null,
	});
}

// jsdom exposes the element but does not implement the dialog top layer.
if (
	typeof HTMLDialogElement !== "undefined" &&
	!HTMLDialogElement.prototype.showModal
) {
	HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};
}

if (typeof window !== "undefined" && !window.matchMedia) {
	window.matchMedia = (media) =>
		Object.assign(new window.EventTarget(), {
			matches: false,
			media,
			onchange: null,
			addListener: () => undefined,
			removeListener: () => undefined,
		});
}
