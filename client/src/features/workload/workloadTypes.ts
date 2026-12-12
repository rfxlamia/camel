/** Mirrors `GET /api/workspaces/:workspaceId/workload` (server modules/workload). */
export interface WorkloadProjectBucket {
	/** null = items with no live project (Board cards and unprojected Tracker items). */
	projectId: number | null;
	name: string | null;
	open: number;
	inProgress: number;
}

export interface WorkloadMember {
	userId: number;
	displayName: string;
	/** Open items, in-progress ones included. */
	open: number;
	inProgress: number;
	projects: WorkloadProjectBucket[];
}

export interface WorkspaceWorkload {
	members: WorkloadMember[];
}
