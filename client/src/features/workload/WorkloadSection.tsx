import { useEffect, useState } from "react";
import { buttonGhostClass } from "../../shared/atomClasses";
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

/** Dashboard section: open work per member, stacked by project (#274). */
export function WorkloadSection({ workspaceId }: { workspaceId: number }) {
	const [state, setState] = useState<LoadState>({ status: "loading" });
	const { settings, activeWorkspace, user } = useWorkspace();
	// undefined until settings load: never fall back to a default limit here.
	const inProgressLimit = settings.workloadInProgressLimit;
	// Owners and Admins: inviting people and setting weekly hours.
	const canManage = activeWorkspace
		? canEditWorkspaceSettings(activeWorkspace.role)
		: false;
	// Keyed by workspace, so switching closes the panel and drops its drafts.
	const [capacityFor, setCapacityFor] = useState<number | null>(null);
	const capacityOpen = capacityFor === workspaceId;
	const [week, setWeek] = useState<CapacityWeek>("this");
	const capacity = useCapacity(workspaceId, week);
	const empty =
		state.status === "ready" ? emptyKind(state.data, capacity.report) : null;

	useEffect(() => {
		let ignore = false;
		setState({ status: "loading" });
		workloadApi
			.get(workspaceId)
			.then((data) => {
				if (!ignore) setState({ status: "ready", data });
			})
			.catch(() => {
				if (!ignore) setState({ status: "error" });
			});
		return () => {
			ignore = true;
		};
	}, [workspaceId]);

	return (
		<section aria-labelledby="workload-heading">
			<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
				<h2
					id="workload-heading"
					className="font-semibold text-sm text-neutral-800"
				>
					Workload
				</h2>
				{state.status === "ready" && (
					<div className="flex flex-wrap items-center gap-3">
						<p className="text-xs tabular-nums text-neutral-600">
							{state.data.unassigned} unassigned
						</p>
						<SegmentedControl
							label="Week"
							options={WEEKS}
							value={week}
							onChange={setWeek}
						/>
						<button
							type="button"
							aria-expanded={capacityOpen}
							onClick={() => setCapacityFor(capacityOpen ? null : workspaceId)}
							className={buttonGhostClass}
						>
							Capacity
						</button>
					</div>
				)}
			</div>
			{capacityOpen && state.status === "ready" && (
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
			)}
			{capacity.error && !capacityOpen && (
				<p role="alert" className="mb-2 text-xs text-neutral-700">
					Couldn't load capacity.
				</p>
			)}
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
