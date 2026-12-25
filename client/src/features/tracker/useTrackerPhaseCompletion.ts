import { useState } from "react";
import { ApiError, api } from "../../api";
import { todayISODate } from "../../shared/boardViewUtils";
import type { TrackerPhase } from "./trackerTypes";
import type { TrackerProjectData } from "./useTrackerProjectData";

/** Why a completion or reopen failed; `needsReason` when open work needs one. */
export class PhaseChangeError extends Error {
	readonly needsReason: boolean;
	constructor(
		message: string,
		options: { needsReason?: boolean; cause?: unknown } = {},
	) {
		super(message, { cause: options.cause });
		this.needsReason = options.needsReason ?? false;
	}
}

const CHANGED = new Set([
	"version_conflict",
	"phase_completed",
	"phase_not_completed",
]);

/** Completing and reopening phases for one project page (#408). */
export function useTrackerPhaseCompletion({
	workspaceId,
	updatePhaseInState,
	loadData,
}: {
	workspaceId: number | null;
	updatePhaseInState: TrackerProjectData["updatePhaseInState"];
	loadData: () => Promise<unknown>;
}) {
	const [completingPhaseId, setCompletingPhaseId] = useState<number | null>(
		null,
	);

	/** Runs the call; throws a PhaseChangeError with something to tell the person. */
	const run = async (
		call: (workspaceId: number) => Promise<TrackerPhase>,
		fallback: string,
	) => {
		if (workspaceId === null) throw new PhaseChangeError(fallback);
		try {
			updatePhaseInState(await call(workspaceId));
		} catch (err) {
			if (err instanceof ApiError && CHANGED.has(err.code ?? "")) {
				void loadData();
				throw new PhaseChangeError(
					"This phase changed while you were working. It has been refreshed; check it and try again.",
					{ cause: err },
				);
			}
			const reasonError = (
				err instanceof ApiError
					? (err.fieldErrors as Record<string, string> | undefined)
					: undefined
			)?.reason;
			if (reasonError)
				throw new PhaseChangeError(reasonError, {
					needsReason: true,
					cause: err,
				});
			throw new PhaseChangeError(
				err instanceof ApiError ? err.message : fallback,
				{ cause: err },
			);
		}
	};

	// `phase` comes from the page's current state, so its version is the latest.
	const completePhase = (phase: TrackerPhase, reason?: string) =>
		run(
			(ws) =>
				api.completeTrackerPhase(ws, phase.id, {
					version: phase.version,
					completedOn: todayISODate(),
					...(reason ? { reason } : {}),
				}),
			"Couldn't complete the phase.",
		);
	const reopenPhase = (phase: TrackerPhase) =>
		run(
			(ws) => api.reopenTrackerPhase(ws, phase.id, { version: phase.version }),
			"Couldn't reopen the phase.",
		);

	return {
		completingPhaseId,
		setCompletingPhaseId,
		completePhase,
		reopenPhase,
	};
}
