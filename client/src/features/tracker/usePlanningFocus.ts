import { useLayoutEffect, useRef, useState } from "react";
import { focusPage, focusPlanningGroup } from "./focusPage";

/**
 * Switching sprint planning swaps what Planning shows, also when someone else
 * does it. If that takes the focused control away, the focus goes to the first
 * group, or to the page while no group is there yet. Returns the ref for the
 * element around the groups.
 */
export function usePlanningFocus(enabled: boolean) {
	const rootRef = useRef<HTMLDivElement>(null);
	const [last, setLast] = useState<{
		enabled: boolean;
		focused: Element | null;
	}>({ enabled, focused: null });
	// Read during render, before the change takes the control out.
	if (last.enabled !== enabled) {
		setLast({ enabled, focused: document.activeElement });
	}

	useLayoutEffect(() => {
		const had = last.focused && last.focused !== document.body;
		if (!had || document.activeElement !== document.body) return;
		focusPlanningGroup(rootRef.current);
		if (document.activeElement === document.body) focusPage();
	}, [last]);

	return rootRef;
}
