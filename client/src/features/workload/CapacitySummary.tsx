import { tagClass } from "../../shared/atomClasses";
import { formatHours } from "./capacityHours";
import type { MemberCapacity } from "./workloadTypes";

interface Props {
	capacity?: Pick<
		MemberCapacity,
		| "capacityMinutes"
		| "unavailable"
		| "overloaded"
		| "plannedMinutes"
		| "unscheduledMinutes"
		| "overdueMinutes"
		| "unestimated"
	>;
	/** The period the figures are for, as it reads after them: "this week". */
	when: string;
}

/**
 * One member's load in a period. Without configured capacity only effort figures show, and
 * only those there are: the counts stay the view (#414).
 */
export function CapacitySummary({ capacity, when }: Props) {
	if (!capacity) return null;
	const {
		capacityMinutes,
		unavailable,
		overloaded,
		plannedMinutes: planned,
		unscheduledMinutes: unscheduled,
		overdueMinutes: overdue,
		unestimated,
	} = capacity;
	const load =
		capacityMinutes === null
			? planned > 0 && `${formatHours(planned)} planned ${when}`
			: unavailable
				? planned > 0 && `${formatHours(planned)} planned of 0 h`
				: `${formatHours(planned)} planned of ${formatHours(capacityMinutes)} ${when}`;
	const rest = [
		unscheduled > 0 && `${formatHours(unscheduled)} unscheduled`,
		overdue > 0 && `${formatHours(overdue)} overdue`,
		unestimated > 0 && `${unestimated} without estimate`,
	].filter((item): item is string => item !== false);
	if (!load && !unavailable && rest.length === 0) return null;
	return (
		<span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-neutral-700">
			{unavailable && (
				<span className={`${tagClass} bg-neutral-100 text-neutral-700`}>
					Unavailable {when}
				</span>
			)}
			{load && <span>{load}</span>}
			{overloaded && (
				<span className={`${tagClass} bg-warning-100 text-warning-900`}>
					Overloaded
				</span>
			)}
			{rest.map((item) => (
				<span key={item}>{item}</span>
			))}
		</span>
	);
}
