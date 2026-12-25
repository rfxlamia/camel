import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

/**
 * Figures of one sprint. Loads again when one of `signals` changes, which must
 * include whatever `load` asks for, and keeps only the newest answer.
 */
export function useSprintFigures<Figures>(
	load: () => Promise<Figures>,
	signals: readonly unknown[],
) {
	const [figures, setFigures] = useState<Figures | null>(null);
	const [failed, setFailed] = useState(false);
	const [retries, setRetries] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a changed signal reloads; `load` is new on every render.
	useEffect(() => {
		let newest = true;
		const run = async () => {
			try {
				const answer = await load();
				if (!newest) return;
				setFigures(answer ?? null);
				setFailed(false);
			} catch {
				if (newest) setFailed(true);
			}
		};
		void run();
		return () => {
			newest = false;
		};
	}, [retries, ...signals]);

	const retry = useCallback(() => {
		setFailed(false);
		setRetries((n) => n + 1);
	}, []);
	return { figures, failed, retry };
}

/** The report of one running sprint. Mount it under a key of the sprint. */
export function useSprintReport(
	workspaceId: number,
	sprintId: number,
	signals: readonly unknown[],
) {
	const { figures, failed, retry } = useSprintFigures(
		() => api.getSprintProgress(workspaceId, sprintId),
		[workspaceId, sprintId, ...signals],
	);
	return { report: figures, failed, retry };
}
