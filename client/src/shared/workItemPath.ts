/** Where a work item opens: the board card panel or the Tracker detail page. */
export function workItemSourcePath(item: {
	id: number;
	key: string;
	source: "board" | "tracker";
	/** A Subtask has no card panel; it opens its own page (#476). */
	parent?: { key: string } | null;
}): string {
	return item.source === "board" && !item.parent
		? `/board/card/${item.id}`
		: `/tracker/${encodeURIComponent(item.key)}`;
}
