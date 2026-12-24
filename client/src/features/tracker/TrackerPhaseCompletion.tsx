import { CircleCheck, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import { rollup } from "../../shared/trackerRollup";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import { lateDays, lateText } from "./trackerPhaseSchedule";
import type { TrackerPhase, WorkItem } from "./trackerTypes";
import { PhaseChangeError } from "./useTrackerPhaseCompletion";

interface Props {
	phase: TrackerPhase;
	/** Every task of the phase, not only the ones a filter shows. */
	allItems: WorkItem[];
	canManage: boolean;
	onComplete: () => void;
	onReopen: () => Promise<unknown>;
}

/** Open Tasks of a group: the ones that count and are neither done nor canceled. */
export function openTaskCount(items: WorkItem[]): number {
	const result = rollup(items);
	return result.kind === "percent" ? result.total - result.completed : 0;
}

/**
 * Under a phase's header: the offer to complete it once its work is done, or
 * when it was completed, how late, and the way to reopen it (#408).
 */
export function TrackerPhaseCompletion({
	phase,
	allItems,
	canManage,
	onComplete,
	onReopen,
}: Props) {
	const stripRef = useRef<HTMLDivElement>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const wasCompleted = useRef(phase.completedOn != null);
	// Completing removes the button that had focus; the strip takes it.
	useEffect(() => {
		if (phase.completedOn != null && !wasCompleted.current) {
			stripRef.current?.focus();
		}
		wasCompleted.current = phase.completedOn != null;
	}, [phase.completedOn]);
	const result = rollup(allItems);
	const finished =
		result.kind === "percent" && result.completed === result.total;

	if (phase.completedOn != null) {
		const late = lateDays(phase);
		return (
			<div
				ref={stripRef}
				tabIndex={-1}
				className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 text-neutral-700 text-xs outline-none"
			>
				<span className="inline-flex items-center gap-1">
					<CircleCheck size={13} aria-hidden />
					Completed {formatDueDate(phase.completedOn)}
				</span>
				{late > 0 && (
					<span className="inline-flex items-center gap-1 text-error-600">
						<TriangleAlert size={12} aria-hidden />
						Completed {lateText(late)}
					</span>
				)}
				{phase.completionReason && (
					<span className="whitespace-pre-wrap" title={phase.completionReason}>
						Reason: {phase.completionReason}
					</span>
				)}
				{canManage && (
					<button
						type="button"
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							setError(null);
							try {
								await onReopen();
							} catch (err) {
								setError(
									err instanceof PhaseChangeError
										? err.message
										: "Couldn't reopen the phase.",
								);
								setBusy(false);
							}
						}}
						className={secondaryButtonClass}
					>
						Reopen
					</button>
				)}
				{error && (
					<span role="alert" className="text-error-700">
						{error}
					</span>
				)}
			</div>
		);
	}

	if (!canManage || !finished) return null;
	return (
		<div className="flex flex-wrap items-center gap-3 px-4 pb-2 text-neutral-800 text-sm">
			<span>All tasks in this phase are done.</span>
			<button type="button" onClick={onComplete} className={primaryButtonClass}>
				Complete phase
			</button>
		</div>
	);
}
