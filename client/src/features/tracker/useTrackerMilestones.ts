import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import { refusalReason } from "./projectSaveError";
import type { TrackerMilestone } from "./trackerTypes";

export interface MilestoneRefusal {
	/** Says why a write was refused and reloads the project. */
	onRefused: (err: unknown) => Promise<unknown>;
	/** Reloads the project; the add form shows the reason itself. */
	onReload: () => Promise<unknown>;
}

/**
 * A project's milestones. Reloads when `reloadKey` changes (the page passes
 * the project object, which is replaced on `tracker.project.updated`), and
 * after each add or remove. Only the newest load's answer is kept.
 */
export function useTrackerMilestones(
	workspaceId: number,
	projectId: number,
	reloadKey: unknown,
	refusal: MilestoneRefusal,
) {
	const { onRefused, onReload } = refusal;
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
				if (refusalReason(err) !== null) void onReload();
				throw new Error(
					err instanceof ApiError ? err.message : "Couldn't add the milestone.",
					{ cause: err },
				);
			}
			await load();
		},
		[workspaceId, projectId, load, onReload],
	);

	const remove = useCallback(
		async (milestone: TrackerMilestone) => {
			try {
				await api.deleteTrackerMilestone(workspaceId, milestone.id);
			} catch (err) {
				if (refusalReason(err) !== null) {
					await onRefused(err);
					return;
				}
				setError("Couldn't remove the milestone.");
				return;
			}
			await load();
		},
		[workspaceId, load, onRefused],
	);

	return { milestones, error, add, remove };
}
