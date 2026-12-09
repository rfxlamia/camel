/** Fade applied to the previous scope's content while the next scope loads. */
export const STALE_FADE_CLASS =
	"transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none";

/**
 * Hide stale content from assistive tech and the tab order. React 18 has no
 * typed `inert` prop, so spread the attribute only while stale.
 */
export function staleAttributes(stale: boolean): Record<string, string> {
	return stale ? { "aria-hidden": "true", inert: "" } : {};
}

export function staleClass(stale: boolean): string {
	return `${STALE_FADE_CLASS} ${stale ? "opacity-50" : ""}`;
}
