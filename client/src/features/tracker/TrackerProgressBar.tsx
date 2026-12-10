import { tagClass } from "../../shared/atomClasses";
import type { RollupResult } from "../../shared/trackerRollup";

interface Props {
	rollup: RollupResult;
}

function progressLabel(rollup: RollupResult) {
	if (rollup.kind !== "percent") {
		return {
			percent: null,
			label: rollup.kind === "no-tasks" ? "No tasks" : "No active work",
		};
	}

	const percent = Math.round(rollup.ratio * 100);
	return { percent, label: `${percent}%` };
}

export function TrackerProgressChip({ rollup }: Props) {
	const { label, percent } = progressLabel(rollup);
	return percent === null ? (
		<span className="text-neutral-600 text-xs">{label}</span>
	) : (
		<span
			className={`bg-neutral-100 text-neutral-700 tabular-nums ${tagClass}`}
		>
			{label}
			<span className="sr-only"> complete</span>
		</span>
	);
}

export default function TrackerProgressBar({
	rollup,
	accentClassName,
}: Props & { accentClassName?: string }) {
	const { percent, label } = progressLabel(rollup);
	if (percent === null) {
		return <span className="text-neutral-600 text-xs">{label}</span>;
	}

	return (
		<div className="flex min-w-0 items-center gap-2">
			<div
				className={`h-1.5 min-w-0 flex-1 rounded-full ${accentClassName ? "bg-white" : "bg-neutral-100"}`}
				role="progressbar"
				aria-label="Progress"
				aria-valuenow={percent}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				<div
					className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${accentClassName ? `bg-current ${accentClassName}` : "bg-ink"}`}
					style={{ width: `${percent}%` }}
				/>
			</div>
			<span className="shrink-0 text-neutral-600 text-xs tabular-nums">
				{label}
			</span>
		</div>
	);
}
