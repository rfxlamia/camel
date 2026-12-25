import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { TrackerMilestone } from "./trackerTypes";

/**
 * A project's milestones, for the notice that offers to convert them into
 * phases (#408). Reloads when `reloadKey` changes (the page passes the project
 * object, which is replaced on `tracker.project.updated`). Only the newest
 * load's answer is kept.
 */
export function useTrackerMilestones(
	workspaceId: number,
	projectId: number,
	reloadKey: unknown,
) {
	const [milestones, setMilestones] = useState<TrackerMilestone[]>([]);
	const seq = useRef(0);

	const load = useCallback(async () => {
		const mine = ++seq.current;
		try {
			const res = await api.listTrackerMilestones(workspaceId, projectId);
			if (mine === seq.current) setMilestones(res.milestones);
		} catch {
			// The notice is optional; without the list there is nothing to offer.
			if (mine === seq.current) setMilestones([]);
		}
	}, [workspaceId, projectId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only signals a reload.
	useEffect(() => {
		void load();
		return () => {
			seq.current++;
		};
	}, [load, reloadKey]);

	return { milestones, reload: load };
}
