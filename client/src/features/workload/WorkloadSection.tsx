import { useEffect, useRef, useState } from "react";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { canEditWorkspaceSettings } from "../settings";
import { CapacityPanel } from "./CapacityPanel";
import { FocusLine } from "./FocusLine";
import { useCapacity } from "./useCapacity";
import { WorkloadEmpty } from "./WorkloadEmpty";
import { WorkloadRow } from "./WorkloadRow";
import { workloadApi } from "./workloadApi";
import type {
	CapacityReport,
	CapacityWeek,
	WorkspaceWorkload,
} from "./workloadTypes";

type LoadState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; data: WorkspaceWorkload };

const WEEKS: { value: CapacityWeek; label: string }[] = [
	{ value: "this", label: "This week" },
	{ value: "next", label: "Next week" },
];

/** Open work per member, with the week's availability beside it (#563). */
export function WorkloadSection({
	workspaceId,
	reloadKey = 0,
}: {
	workspaceId: number;
	reloadKey?: number;
}) {
	const [state, setState] = useState<LoadState>({ status: "loading" });
	// null until a response is applied, so the first load is never a quiet one.
	const loadedWorkspaceId = useRef<number | null>(null);
	const seenReloadKey = useRef(reloadKey);
	const { settings, activeWorkspace, user } = useWorkspace();
	// undefined until settings load: never fall back to a default limit here.
	const inProgressLimit = settings.workloadInProgressLimit;
	// Owners and Admins: inviting people and setting weekly hours.
	const canManage = activeWorkspace
		? canEditWorkspaceSettings(activeWorkspace.role)
		: false;
	const [week, setWeek] = useState<CapacityWeek>("this");
	const capacity = useCapacity(workspaceId, week);
	const empty =
		state.status === "ready" ? emptyKind(state.data, capacity.report) : null;

	useEffect(() => {
		let ignore = false;
		// Read reloadKey so a member change refetches without a loading flash.
		const quiet =
			loadedWorkspaceId.current === workspaceId && Number.isFinite(reloadKey);
		if (!quiet) setState({ status: "loading" });
		workloadApi
			.get(workspaceId)
			.then((data) => {
				if (ignore) return;
				loadedWorkspaceId.current = workspaceId;
				setState({ status: "ready", data });
			})
			.catch(() => {
				if (ignore || quiet) return;
				setState({ status: "error" });
			});
		return () => {
			ignore = true;
		};
	}, [workspaceId, reloadKey]);

	useEffect(() => {
		if (seenReloadKey.current === reloadKey) return;
		seenReloadKey.current = reloadKey;
		void capacity.reload();
	}, [reloadKey, capacity.reload]);

	return (
		<div className="space-y-8">
			<section aria-labelledby="workload-heading">
				<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
					<h2
						id="workload-heading"
						className="font-semibold text-sm text-neutral-800"
					>
						Workload
					</h2>
					{state.status === "ready" && (
						<p className="text-xs tabular-nums text-neutral-600">
							{state.data.unassigned} unassigned
						</p>
					)}
				</div>
				<div className="rounded-lg border border-neutral-200 bg-white shadow-md">
					{state.status === "loading" && (
						<p role="status" className="px-4 py-6 text-sm text-neutral-600">
							Loading workload...
						</p>
					)}
					{state.status === "error" && (
						<p role="alert" className="px-4 py-6 text-sm text-neutral-700">
							Couldn't load workload. Refresh the page to try again.
						</p>
					)}
					{empty && <WorkloadEmpty kind={empty} canInvite={canManage} />}
					{empty === "solo" && (
						// A team of one has no rows, but its focus still shows.
						<div className="px-4 pb-3 text-center">
							<FocusLine focus={capacity.report?.members[0]?.focus} />
						</div>
					)}
					{state.status === "ready" && !empty && (
						<WorkloadRows
							workspaceId={workspaceId}
							data={state.data}
							inProgressLimit={inProgressLimit}
							capacity={capacity.report}
							week={capacity.reportWeek}
						/>
					)}
				</div>
			</section>
			{state.status === "ready" && (
				<section aria-labelledby="availability-heading">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
						<h2
							id="availability-heading"
							className="font-semibold text-sm text-neutral-800"
						>
							Availability
						</h2>
						<SegmentedControl
							label="Week"
							options={WEEKS}
							value={week}
							onChange={setWeek}
						/>
					</div>
					<CapacityPanel
						key={workspaceId}
						workspaceId={workspaceId}
						members={state.data.members}
						canEdit={canManage}
						currentUserId={user.id}
						report={capacity.report}
						reportWeek={capacity.reportWeek}
						error={capacity.error}
						onChanged={capacity.reload}
					/>
				</section>
			)}
		</div>
	);
}

/**
 * Which empty state applies, if any (#274 AC6: solo, or nobody has open work).
 * Nobody is idle while the week has effort or an absence to show (#414).
 */
function emptyKind(
	data: WorkspaceWorkload,
	capacity: CapacityReport | null,
): "solo" | "idle" | null {
	if (data.members.length <= 1) return "solo";
	const quiet =
		data.members.every((m) => m.open === 0) &&
		!capacity?.members.some(
			(m) =>
				m.plannedMinutes > 0 ||
				m.unscheduledMinutes > 0 ||
				m.overdueMinutes > 0 ||
				m.unestimated > 0 ||
				m.unavailable ||
				m.overloaded ||
				m.focus,
		);
	return quiet ? "idle" : null;
}

function WorkloadRows({
	workspaceId,
	data,
	inProgressLimit,
	capacity,
	week,
}: {
	workspaceId: number;
	data: WorkspaceWorkload;
	inProgressLimit: number | undefined;
	capacity: CapacityReport | null;
	week: CapacityWeek;
}) {
	const maxOpen = Math.max(0, ...data.members.map((m) => m.open));
	return (
		<ul>
			{data.members.map((member) => (
				<WorkloadRow
					key={member.userId}
					workspaceId={workspaceId}
					member={member}
					maxOpen={maxOpen}
					inProgressLimit={inProgressLimit}
					capacity={capacity?.members.find((m) => m.userId === member.userId)}
					week={week}
				/>
			))}
		</ul>
	);
}
