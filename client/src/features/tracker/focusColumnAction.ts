// #472: after "Customize columns" or "Use workspace columns" the used button
// goes away with its columns, so focus goes to the button that takes its place.

type ColumnButton = "customize" | "workspace";

let wanted: string | null = null;
const refs = new Map<string, (button: HTMLButtonElement | null) => void>();

const keyOf = (projectId: number, button: ColumnButton) =>
	`${projectId}:${button}`;

/** Ask before the change is sent: the Board can reload before the answer. */
export function requestColumnFocus(projectId: number, button: ColumnButton) {
	wanted = keyOf(projectId, button);
}

export function cancelColumnFocus() {
	wanted = null;
}

/** A callback ref that stays the same, so only a new button runs it. */
export function columnFocusRef(projectId: number, button: ColumnButton) {
	const key = keyOf(projectId, button);
	let ref = refs.get(key);
	if (!ref) {
		ref = (element) => {
			if (!element || wanted !== key) return;
			wanted = null;
			// Not away from wherever the member has gone since.
			const active = document.activeElement;
			if (active === null || active === document.body) element.focus();
		};
		refs.set(key, ref);
	}
	return ref;
}
