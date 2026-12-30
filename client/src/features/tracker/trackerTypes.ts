export type TrackerVocabularyKind = "status" | "priority" | "label";

export type TrackerStatusCategory =
	| "backlog"
	| "started"
	| "completed"
	| "canceled";

export interface TrackerVocabulary {
	id: number;
	kind: TrackerVocabularyKind;
	name: string;
	position: number;
	colour: string;
	slot?: "backlog" | "todo" | "in_progress" | "done" | "canceled" | null;
	category?: TrackerStatusCategory | null;
	createdAt?: string;
}

export interface TrackerItemAssignee {
	id: number;
	username: string;
	displayName: string;
}

export interface WorkItem {
	id: number;
	key: string;
	title: string;
	description: string;
	projectId?: number | null;
	phaseId?: number | null;
	epicId?: number | null;
	/** The sprint it is in now; a Subtask reports its Task's (#409). */
	sprintId?: number | null;
	/** Its place on Planning in that sprint, or in "No sprint". */
	sprintPosition?: number | null;
	startDate?: string | null;
	endDate?: string | null;
	completedAt?: string | null;
	position?: number;
	status: TrackerVocabulary;
	priority: TrackerVocabulary | null;
	labels: TrackerVocabulary[];
	assignees: TrackerItemAssignee[];
	version: number;
	createdAt: string;
	updatedAt: string;
	canonicalKey?: string;
	redirectFrom?: string;
	columnId?: number | null;
	itemType?: "task" | "epic" | "subtask";
	columnName?: string | null;
	dueDate?: string | null;
	startedAt?: string | null;
	doneAt?: string | null;
	checklist?: { done: number; total: number };
	/** Null on a Task; a Subtask follows this Task's project and Epic. */
	parent?: SubtaskParent | null;
	/** Only when its project is archived (#564): the item is read only. */
	projectArchived?: boolean;
	subtasks?: SubtaskCounts;
	/** Null while its project does not use time estimates (#410). */
	estimate?: EstimateFigures | null;
}

export type TrackerItem = WorkItem;
/** A Task's live Subtasks; `total` leaves the canceled ones out (#476). */
export interface SubtaskCounts {
	done: number;
	total: number;
	canceled: number;
}

/** The Task a Subtask belongs to. */
export interface SubtaskParent {
	id: number;
	key: string;
	title: string;
}

export type WorkItemSource = "board" | "tracker";

/** One assignee's time for an item; null is unknown, which is not 0. */
export interface EstimatePerson {
	id: number;
	username: string | null;
	displayName: string;
	minutes: number | null;
}

/** What a Subtask adds to a Task that adds up its Subtasks. */
export interface EstimateSubtask extends EstimateFigures {
	id: number;
	key: string;
	title: string;
}

export type TimeSource = "assignees" | "subtasks";

/** Known time, null when there is none, and how many parts have none. */
export interface EstimateFigures {
	minutes: number | null;
	missing: number;
}

/** The deadline, and what the person thinks so far; nobody else sees that. */
export interface OwnEstimateRequest {
	dueDate: string | null;
	draft: number | null;
}

/** The estimate of a Task or Subtask, with the parts it could count (#410). */
export interface ItemEstimate extends EstimateFigures {
	source: TimeSource;
	/** What it would count from each source. */
	sources: Record<TimeSource, EstimateFigures>;
	/** Stands for all of this; a write of an outdated one is refused. */
	token: string;
	/** Whether the signed-in person may change everyone's part. */
	canManage: boolean;
	/** Whether they can ask somebody for a time that is missing here. */
	canAsk: boolean;
	/** What they are asked for here themselves, with their own draft. */
	request: OwnEstimateRequest | null;
	people: EstimatePerson[];
	subtasks: EstimateSubtask[];
}

/** A finish-to-start link: the successor waits for the predecessor. */
export interface TrackerDependency {
	predecessorId: number;
	successorId: number;
}

/** Planned covers both status slots before work starts. */
export type EpicState = "planned" | "in_progress" | "done" | "canceled";

/** An outcome that groups Tasks of one project, across its phases (#475). */
export interface TrackerEpic {
	id: number;
	key: string;
	projectId: number;
	title: string;
	description: string;
	state: EpicState;
	/** `YYYY-MM-DD`, or null while not planned (#633). */
	startDate: string | null;
	targetDate: string | null;
	/** Set when the Epic is Done; the reason only if Tasks were still open. */
	completedOn: string | null;
	completionReason: string | null;
	/** Saved order in the project; null before the server placed it. */
	position: number | null;
	version: number;
	createdAt: string;
	updatedAt: string;
}

export type SprintState = "planned" | "running" | "ended";

/** A short cycle of work in one project (#409). */
export interface TrackerSprint {
	id: number;
	projectId: number;
	number: number;
	name: string;
	goal: string;
	/** Planned dates (YYYY-MM-DD). */
	startDate: string | null;
	endDate: string | null;
	/** When it really started and ended. */
	startedAt: string | null;
	endedAt: string | null;
	/** The zone an ended sprint's days are in; null until it ends. */
	timeZone: string | null;
	state: SprintState;
	/** Running past its planned end, by the workspace's calendar. */
	overdue: boolean;
	version: number;
}

/** A named date span on a project's timeline (#237). */
export interface TrackerMilestone {
	id: number;
	projectId: number;
	name: string;
	/** Inclusive first day, `YYYY-MM-DD`. */
	startDate: string;
	/** Inclusive last day, `YYYY-MM-DD`. */
	endDate: string;
	createdAt: string;
	/** A phase already stands in for it (#408). */
	converted?: boolean;
}

export interface TrackerPhase {
	id: number;
	projectId: number;
	name: string;
	subtitle: string;
	startDate: string | null;
	endDate: string | null;
	position: number;
	version: number;
	/** The day it was actually completed, apart from the planned dates (#408). */
	completedOn?: string | null;
	/** Why it was completed with open tasks. */
	completionReason?: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface ProjectManager {
	userId: number;
	/** Null until a person who signed up with a provider picks one. */
	username: string | null;
	displayName: string;
}

export interface TrackerProject {
	id: number;
	name: string;
	/** Empty until a manager writes one (#563). Absent on older responses. */
	description?: string;
	/** Kebab-case Lucide icon name; null or absent shows the default mark. */
	icon?: string | null;
	startDate: string | null;
	endDate: string | null;
	position: number;
	version: number;
	/** Optional planning settings; absent means off. */
	sprintsEnabled?: boolean;
	timeEstimatesEnabled?: boolean;
	/** The view the project opens on for someone without one of their own. */
	defaultView?: string;
	/** Whether the signed-in person may change this project's settings. */
	canManage?: boolean;
	/** Whether the signed-in person may add and remove project managers. */
	canAppoint?: boolean;
	managers?: ProjectManager[];
	phases: TrackerPhase[];
	/** Set while it is archived (#564): hidden from lists and read only. */
	archivedAt?: string | null;
	createdAt?: string;
	updatedAt?: string;
}

export interface TrackerEvent {
	id: number;
	eventType: string;
	trackerItemId: number | null;
	title: string | null;
	actor: { username: string; displayName: string } | null;
	payload?: Record<string, unknown> | null;
	createdAt: string;
}
