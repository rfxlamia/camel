import { useWorkspace } from "../../shared/WorkspaceContext";
import { WorkloadSection } from "./WorkloadSection";

/** Workspace → Team. Workload stays the existing section (#563). */
export function TeamPage() {
	const { activeWorkspaceId } = useWorkspace();
	if (activeWorkspaceId === null) return null;
	return (
		<div className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">
			<WorkloadSection workspaceId={activeWorkspaceId} />
		</div>
	);
}
