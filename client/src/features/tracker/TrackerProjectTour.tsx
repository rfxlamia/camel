import type { Driver } from "driver.js";
import { useEffect, useRef } from "react";

interface Props {
	/** The person finished or closed the tour. */
	onEnd: () => void;
	/** The tour could not be loaded or shown. */
	onFailed: () => void;
}

/** Where focus belongs before and after the tour. */
function focusPage() {
	const target =
		document.querySelector<HTMLElement>('[data-tour="settings"]') ??
		document.getElementById("main-content");
	target?.focus();
}

/** Runs the project page tour for as long as it is mounted. */
export function TrackerProjectTour(props: Props) {
	const handlers = useRef(props);
	handlers.current = props;

	useEffect(() => {
		let removed = false;
		let tour: Driver | undefined;
		void import("./projectTour")
			.then(({ startProjectTour }) => {
				if (removed) return;
				// Driver.js hands focus back to whatever has it now.
				focusPage();
				tour = startProjectTour(() => {
					if (removed) return;
					// Driver.js restores focus right after this callback, from a
					// later step to a button that is gone.
					queueMicrotask(() => {
						if (removed) return;
						focusPage();
						handlers.current.onEnd();
					});
				});
			})
			.catch(() => {
				if (!removed) handlers.current.onFailed();
			});
		return () => {
			removed = true;
			tour?.destroy();
		};
	}, []);

	return null;
}
