import type { WorkCounts } from "./projectDeletion";

export const TRASH_PAGE_SIZE = 50;

/** One item of `GET /trash` (#557). */
export type TrashEntry = {
	kind: "item";
	id: number;
	key: string;
	title: string;
	type: "task" | "subtask" | "epic";
	deletedAt: string;
	deletedBy: string | null;
	/** Entries deleted together share it. */
	group: string;
	groupSize?: number;
	filesMayBeGone: boolean;
};

export type Restored = {
	restored: { id: number; key: string }[];
	count: number;
	notes: string[];
};

/** A deleted project, with the work that was deleted with it (#564). */
export type TrashedProject = {
	id: number;
	name: string;
	icon: string | null;
	archived: boolean;
	counts: WorkCounts;
	deletedAt: string;
	deletedBy: string | null;
};

export type RestoredProject = {
	project: { id: number; name: string };
	count: number;
	notes: string[];
};
