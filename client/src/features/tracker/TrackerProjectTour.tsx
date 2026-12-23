import type { Driver } from "driver.js";
import { useEffect, useRef } from "react";

interface Props {
	/** Whether the viewer may add phases and milestones. */
	canManage: boolean;
	/** The person finished or closed the tour. */
	onEnd: () => void;
	/** The tour could not be loaded or shown. */
	onFailed: () => void;
}

const OPEN_MODAL = 'dialog[open], [aria-modal="true"]';

/** Where focus belongs before and after the tour. */
function focusPage() {
	const target =
		document.querySelector<HTMLElement>('[data-tour="settings"]') ??
		document.getElementById("main-content");
	target?.focus();
}

/**
 * Runs the project page tour for as long as it is mounted. Driver.js locks the
 * whole page and does not know about other dialogs, so the tour gives way to
 * one: it does not start over it, and ends when one opens (Cmd/Ctrl+K).
 */
export function TrackerProjectTour(props: Props) {
	const handlers = useRef(props);
	handlers.current = props;

	useEffect(() => {
		let removed = false;
		let tour: Driver | undefined;
		let dialogTookOver = false;
		const giveWay = ({ target }: FocusEvent) => {
			if (!(target instanceof Element) || !target.closest(OPEN_MODAL)) return;
			dialogTookOver = true;
			tour?.destroy();
		};
		void import("./projectTour")
			.then(({ startProjectTour }) => {
				if (removed) return;
				if (document.querySelector(OPEN_MODAL)) {
					handlers.current.onEnd();
					return;
				}
				// Driver.js hands focus back to whatever has it now.
				focusPage();
				tour = startProjectTour(() => {
					document.removeEventListener("focusin", giveWay);
					if (removed) return;
					// Driver.js restores focus right after this callback, from a
					// later step to a button that is gone.
					queueMicrotask(() => {
						if (removed) return;
						if (!dialogTookOver) focusPage();
						handlers.current.onEnd();
					});
				}, handlers.current.canManage);
				document.addEventListener("focusin", giveWay);
			})
			.catch(() => {
				if (!removed) handlers.current.onFailed();
			});
		return () => {
			removed = true;
			document.removeEventListener("focusin", giveWay);
			tour?.destroy();
		};
	}, []);

	return null;
}
