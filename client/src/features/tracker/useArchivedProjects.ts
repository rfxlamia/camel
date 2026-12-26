import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { TrackerProject } from "./trackerTypes";
import type { SubscribeLiveEvents } from "./useLiveItemSubscription";
import { useReconnect } from "./useReconnect";

/** The workspace's archived projects (#564), loaded while `shown`. */
export function useArchivedProjects({
	workspaceId,
	shown,
	subscribeTrackerEvents,
	connectionRevision,
}: {
	workspaceId: number | null;
	shown: boolean;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	connectionRevision?: number;
}) {
	/** Null until the first load; a failed reload keeps what is shown. */
	const [projects, setProjects] = useState<TrackerProject[] | null>(null);
	const [failed, setFailed] = useState(false);
	const requestRef = useRef(0);

	const reload = useCallback(async () => {
		if (workspaceId === null || !shown) return;
		const request = ++requestRef.current;
		setFailed(false);
		try {
			const loaded = await api.listArchivedProjects(workspaceId);
			if (request === requestRef.current) setProjects(loaded);
		} catch {
			if (request === requestRef.current) setFailed(true);
		}
	}, [workspaceId, shown]);

	useEffect(() => {
		void reload();
	}, [reload]);
	useEffect(() => {
		if (!shown) return;
		return subscribeTrackerEvents?.(({ type }) => {
			if (type.startsWith("tracker.project.")) void reload();
		});
	}, [subscribeTrackerEvents, shown, reload]);
	useReconnect(connectionRevision, reload);

	return { projects, failed, reload };
}

export type ArchivedProjectList = ReturnType<typeof useArchivedProjects>;
