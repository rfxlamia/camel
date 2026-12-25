import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { SprintReport } from "./trackerSprintApi";

/**
 * The report of one running sprint. Loads again when one of `signals` changes,
 * and keeps only the newest answer. Mount it under a key of the sprint.
 */
export function useSprintReport(
	workspaceId: number,
	sprintId: number,
	signals: readonly unknown[],
) {
	const [report, setReport] = useState<SprintReport | null>(null);
	const [failed, setFailed] = useState(false);
	const [retries, setRetries] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a changed signal reloads.
	useEffect(() => {
		let newest = true;
		const load = async () => {
			try {
				const answer = await api.getSprintProgress(workspaceId, sprintId);
				if (!newest) return;
				setReport(answer ?? null);
				setFailed(false);
			} catch {
				if (newest) setFailed(true);
			}
		};
		void load();
		return () => {
			newest = false;
		};
	}, [workspaceId, sprintId, retries, ...signals]);

	const retry = useCallback(() => {
		setFailed(false);
		setRetries((n) => n + 1);
	}, []);
	return { report, failed, retry };
}
