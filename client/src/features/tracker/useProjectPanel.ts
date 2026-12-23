import { useState } from "react";

type ProjectPanel = "settings" | "tour";

/**
 * What is open on top of a project page: its settings, the tour or nothing.
 * Closes when the page moves to another project or cannot show this one, and
 * does not reopen when it comes back.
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

	return {
		panel: stale ? null : (open?.panel ?? null),
		showPanel: (panel: ProjectPanel | null) =>
			setOpen(panel && { projectId, panel }),
	};
}
