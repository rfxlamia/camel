import { Folder } from "lucide-react";
import { useNavigate } from "react-router";
import { formatDueDate } from "../../shared/boardViewUtils";
import { getTrackerPalette } from "../../shared/trackerPalette";
import {
	deriveBounds,
	isProjectOverdue,
	rollup,
} from "../../shared/trackerRollup";
import type { TrackerItem, TrackerProject } from "../../types";
import { TrackerHealthPill } from "./TrackerHealthPill";
import TrackerProgressBar from "./TrackerProgressBar";

interface Props {
	project: TrackerProject;
	items: TrackerItem[];
}

function formatDateRange(items: TrackerItem[]): string | null {
	const { startDate, endDate } = deriveBounds(items);
	if (startDate && endDate) {
		return `${formatDueDate(startDate)} – ${formatDueDate(endDate)}`;
	}
	if (startDate) return formatDueDate(startDate);
	if (endDate) return formatDueDate(endDate);
	return null;
}

export default function TrackerProjectCard({ project, items }: Props) {
	const navigate = useNavigate();
	const projectItems = items.filter((item) => item.projectId === project.id);
	const rollupResult = rollup(projectItems);
	const overdue = isProjectOverdue(project, items);
	const dateRange = formatDateRange(projectItems);
	const palette = getTrackerPalette(project.id);
	const hasTasks = projectItems.length > 0;
	const taskLabel = `${projectItems.length} task${projectItems.length === 1 ? "" : "s"}`;

	return (
		<div
			className={`relative rounded-lg border border-neutral-200 shadow-md transition-[translate,border-color] duration-150 hover:-translate-y-0.5 hover:border-neutral-300 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${palette.surface}`}
		>
			<button
				type="button"
				aria-label={project.name}
				onClick={() => navigate(`/tracker/p/${project.id}`)}
				className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 active:bg-neutral-900/[0.02]"
			/>
			<div className="pointer-events-none relative p-4">
				<div className="flex flex-wrap items-start justify-between gap-2">
					<div className="flex min-w-0 flex-1 items-center gap-2.5">
						<span
							className={`grid size-9 shrink-0 place-items-center rounded-md bg-white ${palette.ink}`}
						>
							<Folder size={18} aria-hidden />
						</span>
						<h3 className="min-w-0 wrap-anywhere font-bold text-ink">
							{project.name}
						</h3>
					</div>
					{(rollupResult.kind === "percent" || overdue) && (
						<TrackerHealthPill overdue={overdue} />
					)}
				</div>
				<div className="mt-3">
					<TrackerProgressBar
						rollup={rollupResult}
						accentClassName={palette.ink}
					/>
				</div>
				{hasTasks && (
					<div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-neutral-600 text-xs">
						<span>{taskLabel}</span>
						{dateRange && (
							<>
								<span aria-hidden>·</span>
								<span>{dateRange}</span>
							</>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
