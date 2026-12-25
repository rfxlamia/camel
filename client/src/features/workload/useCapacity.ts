import { useCallback, useEffect, useRef, useState } from "react";
import { workloadApi } from "./workloadApi";
import type { CapacityReport } from "./workloadTypes";

interface State {
	workspaceId: number;
	report: CapacityReport | null;
	error: boolean;
}

/**
 * The workspace's capacity this week. `reload` keeps what is shown until the
 * new report arrives, so open forms and their drafts stay.
 */
export function useCapacity(workspaceId: number) {
	const [state, setState] = useState<State | null>(null);
	const latest = useRef(0);

	const reload = useCallback(async () => {
		const request = ++latest.current;
		try {
			const report = await workloadApi.getCapacity(workspaceId);
			if (request === latest.current)
				setState({ workspaceId, report, error: false });
		} catch {
			if (request !== latest.current) return;
			setState((current) => ({
				workspaceId,
				report: current?.workspaceId === workspaceId ? current.report : null,
				error: true,
			}));
		}
	}, [workspaceId]);

	useEffect(() => {
		void reload();
		return () => {
			latest.current += 1;
		};
	}, [reload]);

	const current = state?.workspaceId === workspaceId ? state : null;
	return {
		report: current?.report ?? null,
		error: current?.error ?? false,
		reload,
	};
}
