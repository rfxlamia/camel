/** Where a work item opens: the board card panel or the Tracker detail page. */
export function workItemSourcePath(item: {
	id: number;
	key: string;
	source: "board" | "tracker";
}): string {
	return item.source === "board"
		? `/board/card/${item.id}`
		: `/tracker/${encodeURIComponent(item.key)}`;
}
