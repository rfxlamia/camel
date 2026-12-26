/** One row of `GET /trash` (#557). Deleted projects become a second kind (#564). */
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
	filesMayBeGone: boolean;
};

export type Restored = {
	restored: { id: number; key: string }[];
	count: number;
	notes: string[];
};
