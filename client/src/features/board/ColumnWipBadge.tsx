// The card count of a column, coloured by its WIP limit.
import type { Column, wipStatus } from "../../types";

const WIP_BADGE = {
	under: { label: "Within WIP limit", className: "bg-white text-neutral-700" },
	at: {
		label: "WIP limit reached",
		className: "bg-warning-100 text-warning-900",
	},
	over: {
		label: "WIP limit exceeded",
		className: "bg-error-100 text-error-900",
	},
};

export function WipBadge({
	column,
	status,
	count,
}: {
	column: Column;
	status: ReturnType<typeof wipStatus>;
	count: number;
}) {
	if (status === "unlimited") {
		return (
			<span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-neutral-700">
				{count}
			</span>
		);
	}
	const { label, className } = WIP_BADGE[status];
	return (
		<span
			title={label}
			className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${className}`}
		>
			<span className="sr-only">{label}: </span>
			{count} / {column.wipLimit}
		</span>
	);
}
