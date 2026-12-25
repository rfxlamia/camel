import { useEffect, useState } from "react";
import { api } from "../../api";
import type { BaselineDetail } from "./trackerBaselineApi";

/**
 * The contents of the chosen baseline. It never changes, so it loads once per
 * choice; `snapshot` is null until the answer for this choice has arrived.
 */
export function useBaselineSnapshot(
	workspaceId: number,
	projectId: number,
	baselineId: number | null,
) {
	const [loaded, setLoaded] = useState<BaselineDetail | null>(null);
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt only signals a retry.
	useEffect(() => {
		setFailed(false);
		if (baselineId === null) return;
		let wanted = true;
		api.getTrackerBaseline(workspaceId, projectId, baselineId).then(
			(answer) => {
				if (wanted) setLoaded(answer);
			},
			() => {
				if (wanted) setFailed(true);
			},
		);
		return () => {
			wanted = false;
		};
	}, [workspaceId, projectId, baselineId, attempt]);

	return {
		snapshot: loaded?.id === baselineId ? loaded : null,
		failed,
		retry: () => setAttempt((count) => count + 1),
	};
}
