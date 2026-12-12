import { useEffect, useState } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { WorkloadRow } from "./WorkloadRow";
import { workloadApi } from "./workloadApi";
import type { WorkspaceWorkload } from "./workloadTypes";

type LoadState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; data: WorkspaceWorkload };

/** Dashboard section: open work per member, stacked by project (#274). */
export function WorkloadSection({ workspaceId }: { workspaceId: number }) {
	const [state, setState] = useState<LoadState>({ status: "loading" });
	// undefined until settings load: never fall back to a default limit here.
	const inProgressLimit = useWorkspace().settings.workloadInProgressLimit;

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
			<h2
				id="workload-heading"
				className="mb-3 font-semibold text-sm text-neutral-800"
			>
				Workload
			</h2>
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
				{state.status === "ready" && (
					<WorkloadRows
						workspaceId={workspaceId}
						data={state.data}
						inProgressLimit={inProgressLimit}
					/>
				)}
			</div>
		</section>
	);
}

function WorkloadRows({
	workspaceId,
	data,
	inProgressLimit,
}: {
	workspaceId: number;
	data: WorkspaceWorkload;
	inProgressLimit: number | undefined;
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
				/>
			))}
		</ul>
	);
}
