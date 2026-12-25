import type { ApiRequest } from "../../shared/apiRequest";
import type { EstimateFigures, TrackerSprint, WorkItem } from "./trackerTypes";

/** Fields to save; a null date is cleared. */
export type SprintChanges = {
	name?: string;
	goal?: string;
	startDate?: string | null;
	endDate?: string | null;
};

/** Where a Task goes: a sprint or none, after or before which Task. */
export type TaskSprintMove = {
	version: number;
	sprintId: number | null;
	/** The sprint it was shown in, so that an old view is refused. */
	fromSprintId: number | null;
	beforeKey?: string;
	afterKey?: string;
};

/** A planned sprint, a new one, or "No sprint". */
export type SprintDestination = number | "new" | null;

/** How to end a sprint: where its open Tasks go, and single ones among them. */
export type SprintEnding = {
	version: number;
	moveTo: SprintDestination;
	tasks: { id: number; moveTo: SprintDestination }[];
};

/** What ending did; `created` is the new sprint that Tasks moved to. */
export type EndedSprint = {
	sprint: TrackerSprint;
	created: TrackerSprint | null;
	completed: number;
	canceled: number;
	moved: number;
};

/** One Task of an ended sprint, as it was then. */
export type SprintHistoryTask = {
	id: number;
	key: string | null;
	title: string;
	/** In the sprint when it started, and not added later. */
	fromStart: boolean;
	outcome: "completed" | "canceled" | "removed" | "moved_on";
	/** The sprint it moved on to; null for "No sprint". */
	destination: string | null;
	/** As it started or joined the sprint, and its last one there (#410). */
	estimate: { from: EstimateFigures; to: EstimateFigures } | null;
};
export type SprintHistory = {
	tasks: SprintHistoryTask[];
	/** Null when the sprint has no estimates to show. */
	estimate: { start: EstimateFigures; end: EstimateFigures } | null;
};

/** What changed on a day; `remaining` is what is open at its end. */
export type BurndownMovements = {
	remaining: number;
	added: number;
	removed: number;
	completed: number;
	reopened: number;
	canceled: number;
	reestimated: number;
};
export type BurndownDay = {
	/** "YYYY-MM-DD" in the sprint's time zone. */
	date: string;
	tasks: BurndownMovements;
	/** Known minutes and Tasks not fully estimated; null in Tasks. */
	minutes: BurndownMovements | null;
	unestimated: number | null;
};

/** A sprint day by day (#413), calculated by the server from its log. */
export type SprintBurndown = {
	unit: "tasks" | "time";
	plannedEndDate: string;
	endedEarly: boolean;
	/** False for a sprint that ended before its zone was recorded: UTC. */
	zoneRecorded: boolean;
	start: {
		remaining: number;
		minutes: number | null;
		unestimated: number | null;
	};
	days: BurndownDay[];
};

/** One ended sprint in the trends (#413). */
export type TrendSprint = {
	id: number;
	name: string;
	plannedEndDate: string;
	/** "YYYY-MM-DD" in the sprint's recorded zone. */
	endedDay: string;
	endedEarly: boolean;
	completed: number;
	/** Null while estimates are off or none were recorded; see `minutes`. */
	effort: EstimateFigures | null;
};
export type SprintTrends = {
	timeEstimatesOn: boolean;
	/** Oldest first. */
	sprints: TrendSprint[];
	/** Over the sprints not ended early. */
	average: {
		sprints: number;
		tasks: number | null;
		timeSprints: number;
		minutes: number | null;
		missing: number;
	};
};

/** The figures of a running sprint (#411), calculated by the server. */
export type SprintReport = {
	days: {
		total: number;
		elapsed: number;
		remaining: number;
		overdueBy: number;
	};
	/** `percent` is null without eligible Tasks. */
	progress: { eligible: number; completed: number; percent: number | null };
	/** Against the Tasks in the sprint at its start. */
	commitment: {
		committed: number;
		completed: number;
		canceled: number;
		removed: number;
		added: number;
	};
	/** Null while time estimates are off. */
	effort: {
		doneMinutes: number;
		/** Null when nothing is estimated. */
		totalMinutes: number | null;
		/** Eligible Tasks that are not fully estimated. */
		missing: number;
		percent: number | null;
	} | null;
	/** Of the people in the sprint until it ends; null once overdue. */
	capacity: {
		from: string;
		to: string;
		/** 0 when only a weekend is left: then no effort shows as planned. */
		workingDays: number;
		members: {
			userId: number;
			displayName: string;
			/** Null when not configured, which is not 0. */
			capacityMinutes: number | null;
			unavailable: boolean;
			plannedMinutes: number;
			unscheduledMinutes: number;
			overdueMinutes: number;
			unestimated: number;
			overloaded: boolean;
		}[];
	} | null;
	/** Calculated by the server; nobody sets it. */
	health: {
		state: "on_track" | "at_risk" | "off_track" | "insufficient_data";
		timePercent: number;
		/** Time passed minus Tasks completed, in points; null without Tasks. */
		gap: number | null;
		openTasks: number;
		overloaded: string[];
	};
};

export function createTrackerSprintApi(request: ApiRequest) {
	return {
		listTrackerSprints: (workspaceId: number, projectId: number) =>
			request<{ sprints: TrackerSprint[] }>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/sprints`,
			),

		/** Running and planned sprints of every project that plans in sprints. */
		listWorkspaceSprints: (workspaceId: number) =>
			request<{
				sprints: { id: number; name: string; projectName: string }[];
			}>(`/workspaces/${workspaceId}/tracker/sprints`),

		createTrackerSprint: (
			workspaceId: number,
			projectId: number,
			body: SprintChanges,
		) =>
			request<TrackerSprint>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/sprints`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		updateTrackerSprint: (
			workspaceId: number,
			id: number,
			patch: SprintChanges & { version: number },
		) =>
			request<TrackerSprint>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}`,
				{ method: "PATCH", body: JSON.stringify(patch) },
			),

		deleteTrackerSprint: (workspaceId: number, id: number, version: number) =>
			request<void>(`/workspaces/${workspaceId}/tracker/sprints/${id}`, {
				method: "DELETE",
				body: JSON.stringify({ version }),
			}),

		startTrackerSprint: (workspaceId: number, id: number, version: number) =>
			request<TrackerSprint>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}/start`,
				{ method: "POST", body: JSON.stringify({ version }) },
			),

		endTrackerSprint: (workspaceId: number, id: number, body: SprintEnding) =>
			request<EndedSprint>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}/end`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		getSprintHistory: (workspaceId: number, id: number) =>
			request<SprintHistory>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}/history`,
			),

		getSprintProgress: (workspaceId: number, id: number) =>
			request<SprintReport>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}/progress`,
			),

		getSprintBurndown: (workspaceId: number, id: number) =>
			request<SprintBurndown>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}/burndown`,
			),

		getSprintTrends: (workspaceId: number, projectId: number) =>
			request<SprintTrends>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/sprint-trends`,
			),

		moveTaskInSprint: (
			workspaceId: number,
			key: string,
			move: TaskSprintMove,
		) =>
			request<WorkItem>(`/workspaces/${workspaceId}/work-items/${key}/sprint`, {
				method: "PATCH",
				body: JSON.stringify(move),
			}),
	};
}
