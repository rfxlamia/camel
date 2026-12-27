/** Where a popover renders: only an open modal dialog itself can be reached. */
export function dialogRoot(anchor: HTMLElement | null): HTMLElement {
	return anchor?.closest("dialog") ?? document.body;
}
