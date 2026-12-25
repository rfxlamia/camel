import { UserAvatar } from "../../shared/UserAvatar";
import { AvailabilityList } from "./AvailabilityList";
import { CapacitySummary } from "./CapacitySummary";
import { WeeklyHoursField } from "./WeeklyHoursField";
import { workloadApi } from "./workloadApi";
import type { CapacityReport, CapacityWeek } from "./workloadTypes";

interface Props {
	workspaceId: number;
	members: { userId: number; displayName: string }[];
	/** Owners and Admins set weekly hours. */
	canEdit: boolean;
	/** Availability is editable on this member's row only. */
	currentUserId: number;
	report: CapacityReport | null;
	/** The week `report` was fetched for. */
	reportWeek: CapacityWeek;
	error: boolean;
	onChanged: () => Promise<void>;
}

/** Weekly hours and availability of every member (#414). */
export function CapacityPanel({
	workspaceId,
	members,
	canEdit,
	currentUserId,
	report,
	reportWeek,
	error,
	onChanged,
}: Props) {
	async function save(userId: number, weeklyMinutes: number | null) {
		await workloadApi.setWeeklyHours(workspaceId, userId, weeklyMinutes);
		await onChanged();
	}

	return (
		<div className="mb-3 rounded-lg border border-neutral-200 bg-white shadow-md">
			{!report && !error && (
				<p role="status" className="px-4 py-6 text-sm text-neutral-600">
					Loading capacity...
				</p>
			)}
			{error && (
				<p role="alert" className="px-4 py-3 text-sm text-neutral-700">
					Couldn't load capacity. Refresh the page to try again.
				</p>
			)}
			{report && (
				<ul aria-label="Capacity by member">
					{members.map((member) => {
						const capacity = report.members.find(
							(m) => m.userId === member.userId,
						);
						return (
							<li
								key={member.userId}
								className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-neutral-100 px-4 py-3 last:border-b-0"
							>
								<span className="flex min-w-0 items-center gap-3">
									<UserAvatar
										userId={member.userId}
										name={member.displayName}
										size={32}
									/>
									<span className="min-w-0 truncate text-sm font-medium text-neutral-900">
										{member.displayName}
									</span>
								</span>
								{capacity && (
									<>
										<div className="order-last w-full">
											<CapacitySummary
												capacity={capacity}
												when={`${reportWeek} week`}
											/>
										</div>
										<WeeklyHoursField
											name={member.displayName}
											minutes={capacity.weeklyMinutes}
											canEdit={canEdit}
											onSave={(minutes) => save(member.userId, minutes)}
										/>
										<AvailabilityList
											workspaceId={workspaceId}
											userId={member.userId}
											name={member.displayName}
											exceptions={capacity.exceptions}
											own={member.userId === currentUserId}
											onChanged={onChanged}
										/>
									</>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
