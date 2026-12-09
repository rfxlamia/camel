/** Focuses the add-card title textarea inside the editor shell. */
export function focusTitle(shell: HTMLDivElement | null, reveal: boolean) {
	const title = shell?.querySelector("textarea");
	if (reveal) title?.scrollIntoView?.({ block: "nearest", inline: "center" });
	title?.focus({ preventScroll: reveal });
}
