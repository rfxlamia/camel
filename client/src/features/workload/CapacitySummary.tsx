import { tagClass } from "../../shared/atomClasses";
import { formatHours } from "./capacityHours";
import type { MemberCapacity } from "./workloadTypes";

/** One member's capacity this week; nothing while it is not configured. */
export function CapacitySummary({ capacity }: { capacity?: MemberCapacity }) {
	if (!capacity || capacity.capacityMinutes === null) return null;
	if (capacity.unavailable) {
		return (
			<span className={`${tagClass} bg-neutral-100 text-neutral-700`}>
				Unavailable this week
			</span>
		);
	}
	return (
		<span className="text-xs tabular-nums text-neutral-700">
			{formatHours(capacity.capacityMinutes)} capacity this week
		</span>
	);
}
