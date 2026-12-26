/**
 * Moves focus to the Project settings button, or to the page's main region
 * while that button is not shown.
 */
export function focusPage() {
	const target =
		document.querySelector<HTMLElement>('[data-tour="settings"]') ??
		document.getElementById("main-content");
	target?.focus();
}

/** The first group on Planning: its heading stays when all else changes. */
export function focusPlanningGroup(root: HTMLElement | null) {
	root?.querySelector<HTMLElement>("[data-planning-group]")?.focus();
}
