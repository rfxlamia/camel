import { useEffect, useState } from "react";
import { UserAvatar } from "../../shared/UserAvatar";
import { WeeklyHoursField } from "./WeeklyHoursField";
import { workloadApi } from "./workloadApi";

interface Props {
	workspaceId: number;
	members: { userId: number; displayName: string }[];
	/** Owners and Admins set weekly hours. */
	canEdit: boolean;
}

type LoadState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; minutes: Map<number, number | null> };

/** Weekly hours of every member (#414). Mount with a key per workspace. */
export function CapacityPanel({ workspaceId, members, canEdit }: Props) {
	const [state, setState] = useState<LoadState>({ status: "loading" });

	useEffect(() => {
		let ignore = false;
		workloadApi
			.getCapacity(workspaceId)
			.then((data) => {
				if (ignore) return;
				const minutes = new Map(
					data.members.map((m) => [m.userId, m.weeklyMinutes]),
				);
				setState({ status: "ready", minutes });
			})
			.catch(() => {
				if (!ignore) setState({ status: "error" });
			});
		return () => {
			ignore = true;
		};
	}, [workspaceId]);

	async function save(userId: number, weeklyMinutes: number | null) {
		await workloadApi.setWeeklyHours(workspaceId, userId, weeklyMinutes);
		setState((current) =>
			current.status === "ready"
				? {
						status: "ready",
						minutes: new Map(current.minutes).set(userId, weeklyMinutes),
					}
				: current,
		);
	}

	return (
		<div className="mb-3 rounded-lg border border-neutral-200 bg-white shadow-md">
			{state.status === "loading" && (
				<p role="status" className="px-4 py-6 text-sm text-neutral-600">
					Loading capacity...
				</p>
			)}
			{state.status === "error" && (
				<p role="alert" className="px-4 py-6 text-sm text-neutral-700">
					Couldn't load capacity. Close and open Capacity to try again.
				</p>
			)}
			{state.status === "ready" && (
				<ul aria-label="Weekly hours">
					{members.map((member) => (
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
							<WeeklyHoursField
								name={member.displayName}
								minutes={state.minutes.get(member.userId) ?? null}
								canEdit={canEdit}
								onSave={(minutes) => save(member.userId, minutes)}
							/>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
