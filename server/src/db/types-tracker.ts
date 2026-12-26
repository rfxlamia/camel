import type { ColumnType } from "kysely";
import type { Generated, Json, Timestamp } from "./types.js";

export interface TrackerDependencies {
	created_at: Generated<Timestamp>;
	created_by: number | null;
	predecessor_id: number;
	project_id: number;
	successor_id: number;
}

export interface TrackerPhases {
	completed_on: Timestamp | null;
	completion_reason: string | null;
	created_at: Generated<Timestamp>;
	deleted_at: Timestamp | null;
	end_date: Timestamp | null;
	id: Generated<number>;
	name: string;
	position: number;
	project_id: number;
	source_milestone_id: number | null;
	start_date: Timestamp | null;
	subtitle: Generated<string>;
	updated_at: Generated<Timestamp>;
	version: Generated<number>;
}

export interface TrackerProjectManagers {
	created_at: Generated<Timestamp>;
	project_id: number;
	user_id: number;
	workspace_id: number;
}

export interface TrackerProjects {
	/** Hidden and read only while set (#564). */
	archived_at: Timestamp | null;
	created_at: Generated<Timestamp>;
	/** What was deleted together with it; NULL while it is live (#564). */
	delete_group: Generated<string | null>;
	/** NULL means List (#471). */
	default_view: string | null;
	deleted_at: Timestamp | null;
	/** Empty until a manager writes one (#563). */
	description: Generated<string>;
	end_date: Timestamp | null;
	icon: string | null;
	id: Generated<number>;
	name: string;
	position: number;
	purged_at: Generated<Timestamp | null>;
	sprints_enabled: Generated<boolean>;
	start_date: Timestamp | null;
	time_estimates_enabled: Generated<boolean>;
	updated_at: Generated<Timestamp>;
	version: Generated<number>;
	workspace_id: number;
}

/** Planning fields of `cards`: the current sprint and its order there (#409). */
interface CardPlanningFields {
	sprint_id: number | null;
	sprint_position: number | null;
	/** What the Task's estimate counts (#410). */
	time_source: Generated<"assignees" | "subtasks">;
}

/** Fields of deleted `cards`; triggers keep all but `purged_at` (#557, #559). */
interface CardDeletionFields {
	delete_group: Generated<string | null>;
	left_sprint_id: Generated<number | null>;
	left_sprint_position: Generated<number | null>;
	old_deleted_at: Generated<Timestamp | null>;
	purged_at: Generated<Timestamp | null>;
}

export type CardTrackerFields = CardPlanningFields & CardDeletionFields;

/** What one assignee estimates for one Task or Subtask (#410). */
export interface CardTimeEstimates {
	card_id: number;
	minutes: number;
	user_id: number;
}

export interface TrackerSprints {
	created_at: Generated<Timestamp>;
	created_by: number | null;
	deleted_at: Timestamp | null;
	end_date: Timestamp | null;
	ended_at: Timestamp | null;
	/** Its project had estimates on at some time while it ran (#410). */
	estimates_used: Generated<boolean>;
	goal: Generated<string>;
	id: Generated<number>;
	name: string;
	number: number;
	project_id: number;
	start_date: Timestamp | null;
	started_at: Timestamp | null;
	/** The workspace's time zone when it ended (#413); null for older ones. */
	time_zone: Generated<string | null>;
	updated_at: Generated<Timestamp>;
	version: Generated<number>;
}

/** What happened to the Tasks of a running sprint; rows are only added. */
export interface TrackerSprintEvents {
	actor_id: number | null;
	card_id: number;
	created_at: Generated<Timestamp>;
	destination_name: string | null;
	/** On `in_scope`, `added` and `estimated` rows; the database fills both. */
	estimate_minutes: Generated<number | null>;
	estimate_missing: Generated<number | null>;
	id: Generated<number>;
	key_number: number | null;
	kind:
		| "in_scope"
		| "added"
		| "removed"
		| "completed"
		| "reopened"
		| "canceled"
		| "moved_on"
		| "closed"
		| "estimated";
	noticed_at: Timestamp | null;
	sprint_id: number;
	title: string;
	workspace_name: string;
}

export interface TrackerVocabularies {
	category: string | null;
	colour: string;
	created_at: Generated<Timestamp>;
	id: Generated<number>;
	kind: string;
	name: string;
	position: number;
	slot: "backlog" | "todo" | "in_progress" | "done" | "canceled" | null;
	workspace_id: number;
}

/** One person asked for one missing part; see `card_estimate_requests`. */
export interface CardEstimateRequests {
	answered_at: Timestamp | null;
	card_id: number;
	draft_minutes: number | null;
	due_date: Timestamp | null;
	id: Generated<number>;
	reminded_on: Timestamp | null;
	requested_at: Generated<Timestamp>;
	requested_by: number | null;
	user_id: number;
}

/** A project's Timeline as it was saved; never updated (#412). */
export interface TrackerBaselines {
	created_at: Generated<Timestamp>;
	id: Generated<number>;
	name: string;
	project_id: number;
	saved_by_name: string;
	/** Written by the INSERT that reads the project; see the baseline store. */
	snapshot: ColumnType<unknown, never, never>;
}

export interface TrackerTables {
	card_estimate_requests: CardEstimateRequests;
	card_time_estimates: CardTimeEstimates;
	tracker_baselines: TrackerBaselines;
	tracker_dependencies: TrackerDependencies;
	tracker_phases: TrackerPhases;
	tracker_project_managers: TrackerProjectManagers;
	tracker_projects: TrackerProjects;
	tracker_sprint_events: TrackerSprintEvents;
	tracker_sprints: TrackerSprints;
	tracker_vocabularies: TrackerVocabularies;
}
