import type { KeyboardEvent } from "react";

/** Arrow, Home and End keys inside a `role="menu"`; `items` can take focus. */
export function moveMenuFocus(event: KeyboardEvent, items: HTMLElement[]) {
	if (items.length === 0) return;
	const index = items.indexOf(document.activeElement as HTMLElement);
	let next: number;
	if (event.key === "ArrowDown") next = (index + 1) % items.length;
	else if (event.key === "ArrowUp")
		next = (index <= 0 ? items.length : index) - 1;
	else if (event.key === "Home") next = 0;
	else if (event.key === "End") next = items.length - 1;
	else return;
	event.preventDefault();
	items[next].focus();
}
