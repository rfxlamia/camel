import type { Generated, Timestamp } from "./types.js";

/** Collaboration tables added by #237 (comments, checklists, milestones), and notifications. */
export interface CardComments {
	attachment_ids: Generated<number[]>;
	author_id: number | null;
	body: string;
	card_id: number;
	created_at: Generated<Timestamp>;
	id: Generated<number>;
	workspace_id: number;
}

export interface CardChecklistItems {
	card_id: number;
	created_at: Generated<Timestamp>;
	created_by: number | null;
	done: Generated<boolean>;
	id: Generated<number>;
	position: number;
	title: string;
	workspace_id: number;
}

export interface TrackerMilestones {
	created_at: Generated<Timestamp>;
	created_by: number | null;
	end_date: Timestamp;
	id: Generated<number>;
	start_date: Timestamp;
	name: string;
	project_id: number;
	workspace_id: number;
}

export interface Notifications {
	actor_id: number | null;
	board_id: number | null;
	body: string | null;
	card_id: number | null;
	created_at: Generated<Timestamp>;
	id: Generated<number>;
	project_id: number | null;
	read_at: Timestamp | null;
	source_deleted: Generated<boolean>;
	sprint_id: number | null;
	title: string;
	type: string;
	user_id: number;
	workspace_id: number;
}

/** Collab tables, merged into `DB` (keeps types.ts under its line budget). */
export interface CollabTables {
	card_checklist_items: CardChecklistItems;
	card_comments: CardComments;
	notifications: Notifications;
	tracker_milestones: TrackerMilestones;
}
