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
	/** Open items with no assignee who is still a member. */
	unassigned: number;
}

/** Mirrors `GET .../workload/members/:userId/items` (server workload-items.ts). */
export interface WorkloadItem {
	id: number;
	key: string;
	source: "board" | "tracker";
	title: string;
	projectId: number | null;
	projectName: string | null;
	status: { name: string; inProgress: boolean };
	priority: string | null;
	/** YYYY-MM-DD: board due date or tracker end date. */
	dueDate: string | null;
}

/** Mirrors `GET .../workload/attention`; each count is its list's length. */
export interface WorkAttention {
	/** Unfinished board cards started more than 7 days ago. */
	aging: WorkloadItem[];
	/** Unfinished items due before today in the workspace timezone. */
	overdue: WorkloadItem[];
}

/** Hours a member has per working day of a date range; 0 = away. */
export interface AvailabilityException {
	id: number;
	/** YYYY-MM-DD, both ends included. */
	startDate: string;
	endDate: string;
	dailyMinutes: number;
}

export interface MemberCapacity {
	userId: number;
	/** null = not configured, not 0. */
	weeklyMinutes: number | null;
	/** Those that end in the current week or later. */
	exceptions: AvailabilityException[];
	/** The item of an unfinished Focus session. */
	focus: { key: string; title: string } | null;
	/** In the report's week; null = not configured. */
	capacityMinutes: number | null;
	unavailable: boolean;
	/** Share of the estimates that falls in the report's week. */
	plannedMinutes: number;
	/** Estimates without any date. */
	unscheduledMinutes: number;
	/** Whole estimates of open work whose dates are past. */
	overdueMinutes: number;
	/** Items without an estimate. */
	unestimated: number;
	overloaded: boolean;
}

export type CapacityWeek = "this" | "next";

/** Mirrors `GET .../workload/capacity` (server capacity-report.ts). */
export interface CapacityReport {
	/** Monday to Sunday in the workspace time zone. */
	week: { from: string; to: string };
	members: MemberCapacity[];
}

/** Mirrors `GET .../workload/assignment-preview`: only the marked members. */
export interface AssignmentMark {
	userId: number;
	mark: "unavailable" | "over_capacity";
}
