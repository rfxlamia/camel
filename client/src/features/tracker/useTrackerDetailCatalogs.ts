import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { WorkspaceMember } from "../../types";
import type { TrackerProject, TrackerVocabulary } from "./trackerTypes";

interface Catalogs {
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	labels: TrackerVocabulary[];
	members: WorkspaceMember[];
	projects: TrackerProject[];
}

const EMPTY: Catalogs = {
	statuses: [],
	priorities: [],
	labels: [],
	members: [],
	projects: [],
};

/**
 * What the Task page's rail offers. A failed load hides the pickers, or keeps
 * the last lists, rather than breaking the page.
 */
export function useTrackerDetailCatalogs(workspaceId: number | null) {
	const [catalogs, setCatalogs] = useState(EMPTY);
	const requested = useRef(0);
	/** The newest request that was answered; older answers do not count. */
	const applied = useRef(0);

	const reloadCatalogs = useCallback(async () => {
		if (workspaceId === null) return;
		const request = ++requested.current;
		try {
			const [statuses, priorities, labels, { members }, projects] =
				await Promise.all([
					api.listTrackerVocabularies(workspaceId, "status"),
					api.listTrackerVocabularies(workspaceId, "priority"),
					api.listTrackerVocabularies(workspaceId, "label"),
					api.getWorkspaceMembers(workspaceId),
					api.listTrackerProjects(workspaceId),
				]);
			if (request < applied.current) return;
			applied.current = request;
			setCatalogs({ statuses, priorities, labels, members, projects });
		} catch {
			// Rail degrades to read-only.
		}
	}, [workspaceId]);

	useEffect(() => {
		void reloadCatalogs();
		return () => {
			// Answers to requests made until now are about the old workspace.
			applied.current = requested.current + 1;
			requested.current++;
		};
	}, [reloadCatalogs]);

	return { ...catalogs, reloadCatalogs };
}
