import { formatDueDate } from "../../shared/boardViewUtils";
import { reportCard } from "./reportCard";
import { TrackerBaselines } from "./TrackerBaselines";
import type { TrackerProjectData } from "./useTrackerProjectData";

type Data = Pick<TrackerProjectData, "itemsByPhase" | "loadData">;

export function ReportSchedule({
	workspaceId,
	project,
	data,
}: {
	workspaceId: number;
	project: NonNullable<TrackerProjectData["project"]>;
	data: Data;
}) {
	return (
		<section className={reportCard}>
			<h2>Schedule</h2>
			<dl className="mt-3 mb-3 flex flex-wrap gap-x-8 gap-y-2">
				{[
					["Start date", project.startDate],
					["End date", project.endDate],
				].map(([label, date]) => (
					<div key={label} className="flex flex-col gap-1">
						<dt className="text-muted">{label}</dt>
						<dd className="font-medium">
							{date ? `${formatDueDate(date)}, ${date.slice(0, 4)}` : "Not set"}
						</dd>
					</div>
				))}
			</dl>
			<TrackerBaselines
				reportView
				key={project.id}
				workspaceId={workspaceId}
				project={project}
				itemsByPhase={data.itemsByPhase}
				onReload={data.loadData}
			/>
		</section>
	);
}
