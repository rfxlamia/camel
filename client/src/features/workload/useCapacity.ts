import { useCallback, useEffect, useRef, useState } from "react";
import { workloadApi } from "./workloadApi";
import type { CapacityReport, CapacityWeek } from "./workloadTypes";

interface State {
	workspaceId: number;
	report: CapacityReport | null;
	/** The week `report` was fetched for. */
	reportWeek: CapacityWeek;
	error: boolean;
}

/**
 * The workspace's capacity in the chosen week. What is shown stays until the
 * new report arrives, so open forms and their drafts stay.
 */
export function useCapacity(workspaceId: number, week: CapacityWeek) {
	const [state, setState] = useState<State | null>(null);
	const latest = useRef(0);
	// Read at call time: a save that started before a week switch must reload
	// the week chosen now.
	const chosen = useRef({ workspaceId, week });
	chosen.current = { workspaceId, week };

	const reload = useCallback(async () => {
		const { workspaceId, week } = chosen.current;
		const request = ++latest.current;
		try {
			const report = await workloadApi.getCapacity(workspaceId, week);
			if (request !== latest.current) return;
			setState({ workspaceId, report, reportWeek: week, error: false });
		} catch {
			if (request !== latest.current) return;
			setState((current) =>
				current?.workspaceId === workspaceId
					? { ...current, error: true }
					: { workspaceId, report: null, reportWeek: week, error: true },
			);
		}
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new workspace or week must refetch.
	useEffect(() => {
		void reload();
		return () => {
			latest.current += 1;
		};
	}, [reload, workspaceId, week]);

	const current = state?.workspaceId === workspaceId ? state : null;
	return {
		report: current?.report ?? null,
		reportWeek: current?.reportWeek ?? week,
		error: current?.error ?? false,
		reload,
	};
}
