export const trackerColumns = {
	project: "w-28",
	phase: "w-24",
	labels: "w-14",
	assignees: "w-16",
	dates: "w-36",
};

export function TrackerListColumns() {
	return (
		<div
			data-testid="tracker-list-columns"
			className="hidden items-center gap-2.5 border-neutral-200 border-b px-6 py-2 font-medium text-neutral-600 text-xs xl:flex"
		>
			<span className="min-w-0 flex-1">Item</span>
			<span className={trackerColumns.project}>Project</span>
			<span className={trackerColumns.phase}>Phase</span>
			<span className={trackerColumns.labels}>Labels</span>
			<span className={trackerColumns.assignees}>Assignees</span>
			<span className={`${trackerColumns.dates} text-right`}>Dates</span>
		</div>
	);
}
