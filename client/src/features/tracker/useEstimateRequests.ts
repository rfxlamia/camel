import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { EstimateRequest } from "./trackerEstimateApi";
import type { TrackerProject, WorkItem } from "./trackerTypes";

const NONE: EstimateRequest[] = [];

/**
 * What the signed-in person is asked to estimate in the project. It loads again
 * when the page replaces the project or its Tasks, which it does for every live
 * event about them. A failed load keeps what is shown: the Task page has the
 * same request.
 */
export function useEstimateRequests(
	workspaceId: number,
	project: TrackerProject,
	items: readonly WorkItem[],
) {
	const enabled = project.timeEstimatesEnabled ?? false;
	const [requests, setRequests] = useState(NONE);
	/** Only the newest load may show its answer, and none from before a change. */
	const newest = useRef(0);

	const reload = useCallback(async () => {
		const mine = ++newest.current;
		try {
			const answer = await api.listEstimateRequests(workspaceId, project.id);
			if (mine === newest.current) setRequests(answer.requests);
		} catch {
			// See above.
		}
	}, [workspaceId, project.id]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a replaced project or list signals a change
	useEffect(() => {
		if (enabled) void reload();
		return () => {
			newest.current++;
		};
	}, [enabled, reload, project, items]);

	/** Shows what was just saved, then loads. */
	const change = (update: (now: EstimateRequest[]) => EstimateRequest[]) => {
		setRequests(update);
		void reload();
	};

	return { requests: enabled ? requests : NONE, reload, change };
}
