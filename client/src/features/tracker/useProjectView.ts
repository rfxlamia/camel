import { useEffect } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	type ProjectView,
	parseProjectView,
	readProjectView,
	writeProjectView,
} from "./projectViewPrefs";
import type { TrackerProject } from "./trackerTypes";

export type { ProjectView };

/**
 * The project page's view. The first of these that names a view wins: the
 * link's `?view=`, the view this person last had in this project, the
 * project's shared default, Timeline. Once the project is loaded the URL names
 * the view on screen, so that a copied link opens the same one, and the view is
 * remembered.
 */
export function useProjectView(project: TrackerProject | undefined) {
	const { user, activeWorkspaceId: workspaceId } = useWorkspace();
	const userId = user.id;
	const projectId = project?.id;
	const [searchParams, setSearchParams] = useSearchParams();
	const { pathname, search, hash, state, key } = useLocation();
	const navigate = useNavigate();

	const asked = searchParams.get("view");
	const view =
		parseProjectView(asked) ??
		(projectId !== undefined && workspaceId !== null
			? readProjectView({ userId, workspaceId, projectId })
			: null) ??
		parseProjectView(project?.defaultView) ??
		"timeline";

	// `key` runs this again after another replace of the URL (the tour request)
	// dropped the view from it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above
	useEffect(() => {
		if (projectId === undefined || workspaceId === null) return;
		if (asked === view) {
			writeProjectView({ userId, workspaceId, projectId }, view);
			return;
		}
		const params = new URLSearchParams(search);
		if (asked === "list") params.delete("group");
		params.set("view", view);
		void navigate(
			{ pathname, search: `?${params}`, hash },
			{ replace: true, state },
		);
	}, [projectId, workspaceId, userId, view, asked, key]);

	const setView = (next: ProjectView) =>
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				params.set("view", next);
				return params;
			},
			{ replace: true },
		);
	return [view, setView] as const;
}
