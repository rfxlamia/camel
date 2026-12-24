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
