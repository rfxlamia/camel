/**
 * Hide the previous scope's content from assistive tech and the tab order
 * while the next scope loads. No visual change: under the 200ms loading delay
 * any dim reads as a blink. React 18 has no typed `inert` prop, so spread the
 * attribute only while stale.
 */
export function staleAttributes(stale: boolean): Record<string, string> {
	return stale ? { "aria-hidden": "true", inert: "" } : {};
}
