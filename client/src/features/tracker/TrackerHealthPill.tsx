import { tagClass } from "../../shared/atomClasses";

export function TrackerHealthPill({ overdue }: { overdue: boolean }) {
	const tone = overdue
		? "bg-error-100 text-error-900"
		: "bg-success-100 text-success-900";

	return (
		<span className={`shrink-0 whitespace-nowrap ${tone} ${tagClass}`}>
			{overdue ? "Overdue" : "On track"}
		</span>
	);
}
