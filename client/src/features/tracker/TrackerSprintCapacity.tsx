import { tagClass } from "../../shared/atomClasses";
import { UserAvatar } from "../../shared/UserAvatar";
import { CapacitySummary } from "../workload";
import type { SprintReport } from "./trackerSprintApi";

/** What the people in the sprint can still take (#414). It only warns. */
export function TrackerSprintCapacity({
	capacity,
}: {
	capacity: SprintReport["capacity"];
}) {
	if (!capacity || capacity.members.length === 0) return null;
	return (
		<div>
			<h4 className="font-semibold text-content text-sm">
				Capacity until the sprint ends
			</h4>
			<p className="text-muted text-xs">
				Planned time covers all open work in this workspace.
			</p>
			{capacity.workingDays === 0 && (
				<p className="text-content text-xs">
					No working days are left before the sprint ends, so open work does not
					show as planned time.
				</p>
			)}
			<ul aria-label="Capacity until the sprint ends">
				{capacity.members.map((member) => (
					<li
						key={member.userId}
						className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1"
					>
						<span className="flex min-w-0 items-center gap-2">
							<UserAvatar
								userId={member.userId}
								name={member.displayName}
								size={24}
							/>
							<span className="truncate text-content text-sm">
								{member.displayName}
							</span>
						</span>
						{member.capacityMinutes === null && (
							<span className={`${tagClass} bg-neutral-100 text-neutral-700`}>
								Capacity not set
							</span>
						)}
						<CapacitySummary capacity={member} when="until the sprint ends" />
					</li>
				))}
			</ul>
		</div>
	);
}
