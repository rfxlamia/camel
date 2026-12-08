import type { Generated, Timestamp } from "./types.js";

/** Collaboration tables added by #237 (comments, checklists, milestones). */
export interface CardComments {
	author_id: number | null;
	body: string;
	card_id: number;
	created_at: Generated<Timestamp>;
	id: Generated<number>;
	workspace_id: number;
}
