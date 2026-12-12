import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import type { TrackerMilestone } from "./trackerTypes";

/**
 * A project's milestones. Reloads when `reloadKey` changes (the page passes
 * the project object, which is replaced on `tracker.project.updated`), and
 * after each add or remove. Only the newest load's answer is kept.
 */
export function useTrackerMilestones(
	workspaceId: number,
	projectId: number,
	reloadKey: unknown,
) {
	const [milestones, setMilestones] = useState<TrackerMilestone[]>([]);
	const [error, setError] = useState<string | null>(null);
	const seq = useRef(0);

	const load = useCallback(async () => {
		const mine = ++seq.current;
		try {
			const res = await api.listTrackerMilestones(workspaceId, projectId);
			if (mine !== seq.current) return;
			setMilestones(res.milestones);
			setError(null);
		} catch {
			if (mine === seq.current) setError("Couldn't load milestones.");
		}
	}, [workspaceId, projectId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only signals a reload.
	useEffect(() => {
		void load();
		return () => {
			seq.current++;
		};
	}, [load, reloadKey]);

	/** Adds a milestone; throws a message to show when it fails. */
	const add = useCallback(
		async (name: string, startDate: string, endDate: string) => {
			try {
				await api.createTrackerMilestone(workspaceId, projectId, {
					name,
					startDate,
					endDate,
				});
			} catch (err) {
				throw new Error(
					err instanceof ApiError ? err.message : "Couldn't add the milestone.",
					{ cause: err },
				);
			}
			await load();
		},
		[workspaceId, projectId, load],
	);

	const remove = useCallback(
		async (milestone: TrackerMilestone) => {
			try {
				await api.deleteTrackerMilestone(workspaceId, milestone.id);
			} catch {
				setError("Couldn't remove the milestone.");
				return;
			}
			await load();
		},
		[workspaceId, load],
	);

	return { milestones, error, add, remove };
}
