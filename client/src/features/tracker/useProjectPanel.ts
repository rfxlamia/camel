import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";

type ProjectPanel = "settings" | "tour";

/**
 * What is open on top of a project page: its settings, the tour or nothing.
 * Closes when the page moves to another project or cannot show this one, and
 * does not reopen when it comes back. Arriving with `{ tour: true }` in the
 * location state opens the tour once.
 */
export function useProjectPanel(projectId: number, available: boolean) {
	const [open, setOpen] = useState<{
		projectId: number;
		panel: ProjectPanel;
	} | null>(null);

	// Cleared while rendering, not in an effect: an effect of an earlier render
	// could run late and close a panel that was just opened.
	const stale = open !== null && (open.projectId !== projectId || !available);
	if (stale) setOpen(null);

	const { pathname, search, hash, state, key } = useLocation();
	const navigate = useNavigate();
	const tourAsked = state?.tour === true;
	// The replace below lands later than this effect may run again.
	const answeredRef = useRef<string | null>(null);
	useEffect(() => {
		if (!available || !tourAsked || answeredRef.current === key) return;
		answeredRef.current = key;
		setOpen({ projectId, panel: "tour" });
		// History keeps the state across reloads, so take the request out of it.
		void navigate({ pathname, search, hash }, { replace: true, state: null });
	}, [available, tourAsked, key, projectId, pathname, search, hash, navigate]);

	return {
		panel: stale ? null : (open?.panel ?? null),
		showPanel: (panel: ProjectPanel | null) =>
			setOpen(panel && { projectId, panel }),
	};
}
