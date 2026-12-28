import { Flag } from "lucide-react";
import { Link } from "react-router";
import { formatDueRange } from "../../shared/boardViewUtils";
import { rollup } from "../../shared/trackerRollup";
import { EpicMark, findEpics } from "./EpicList";
import { EPIC_STATES } from "./epicState";
import TrackerProgressBar from "./TrackerProgressBar";
import { TrackerSprintReport } from "./TrackerSprintReport";
import type { TrackerEpic, TrackerItem, TrackerSprint } from "./trackerTypes";

const rowClass =
	"flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-2 text-sm hover:bg-neutral-100 focus-visible:outline-focus";
const moreClass = "cursor-pointer py-2 text-sm text-muted hover:text-content";

export function OverviewEpics({
	epics,
	items,
}: {
	epics: TrackerEpic[];
	items: TrackerItem[];
}) {
	if (!epics.length) return null;
	const sorted = findEpics(epics, "");
	const rows = (entries: TrackerEpic[]) => (
		<ul>
			{entries.map((epic) => {
				const progress = rollup(
					items.filter((item) => item.epicId === epic.id),
				);
				return (
					<li key={epic.id}>
						<Link
							to={`?view=planning&epic=${epic.id}`}
							aria-label={`${epic.key} ${epic.title}`}
							aria-describedby={`overview-state-${epic.id} overview-progress-${epic.id}`}
							className={rowClass}
						>
							<span className="flex min-w-0 flex-[1_1_14rem] items-center gap-2">
								<EpicMark id={epic.id} />
								<span className="text-xs text-muted">{epic.key}</span>
								<span className="font-medium wrap-anywhere">{epic.title}</span>
							</span>
							<span
								id={`overview-state-${epic.id}`}
								className="w-20 text-xs text-muted"
							>
								{
									EPIC_STATES.find((option) => option.value === epic.state)
										?.label
								}
							</span>
							<div
								id={`overview-progress-${epic.id}`}
								className="flex w-44 max-w-full items-center gap-3"
							>
								{progress.kind === "percent" && (
									<span className="text-xs tabular-nums text-muted">
										{progress.completed}/{progress.total}
									</span>
								)}
								<div className="min-w-0 flex-1">
									<TrackerProgressBar rollup={progress} />
								</div>
							</div>
						</Link>
					</li>
				);
			})}
		</ul>
	);
	return (
		<section aria-label="Epics" className="space-y-2">
			<h2 className="font-semibold">Epics</h2>
			{rows(sorted.slice(0, 5))}
			{sorted.length > 5 && (
				<details>
					<summary className={moreClass}>
						More epics ({sorted.length - 5})
					</summary>
					{rows(sorted.slice(5))}
				</details>
			)}
		</section>
	);
}

function SprintLink({ sprint }: { sprint: TrackerSprint }) {
	const dates = formatDueRange(sprint.startDate, sprint.endDate);
	return (
		<Link
			to="?view=planning"
			aria-label={sprint.name}
			aria-describedby={dates ? `overview-dates-${sprint.id}` : undefined}
			className={rowClass}
		>
			<Flag size={15} aria-hidden className="text-muted" />
			<span className="min-w-0 flex-1 font-medium wrap-anywhere">
				{sprint.name}
			</span>
			{dates && (
				<span
					id={`overview-dates-${sprint.id}`}
					className="text-xs text-muted tabular-nums"
				>
					{dates}
				</span>
			)}
		</Link>
	);
}

export function OverviewSprints({
	sprints,
	enabled,
	workspaceId,
}: {
	sprints: TrackerSprint[];
	enabled: boolean;
	workspaceId: number | null;
}) {
	const active = enabled
		? sprints.find((s) => s.state === "running")
		: undefined;
	const planned = enabled
		? sprints
				.filter((s) => s.state === "planned")
				.sort((a, b) => {
					if (a.startDate === b.startDate) return a.number - b.number;
					if (!a.startDate) return 1;
					if (!b.startDate) return -1;
					return a.startDate.localeCompare(b.startDate);
				})
		: [];
	const history = sprints.filter((s) => s.state === "ended");
	if (!active && !planned.length && !history.length) return null;
	return (
		<section
			aria-label="Sprints"
			className="space-y-3 border-b border-neutral-200 pb-4"
		>
			{active && (
				<div>
					<h2 className="font-semibold">Current sprint</h2>
					<SprintLink sprint={active} />
					{workspaceId !== null && (
						<TrackerSprintReport
							key={active.id}
							compact
							workspaceId={workspaceId}
							sprintId={active.id}
							signals={[active.version]}
						/>
					)}
				</div>
			)}
			{planned[0] && (
				<div>
					<h2
						className={
							active ? "text-xs font-medium text-muted" : "font-semibold"
						}
					>
						{active ? "Up next" : "Upcoming sprint"}
					</h2>
					<SprintLink sprint={planned[0]} />
				</div>
			)}
			{planned.length > 1 && (
				<details>
					<summary className={moreClass}>
						More upcoming sprints ({planned.length - 1})
					</summary>
					{planned.slice(1).map((s) => (
						<SprintLink key={s.id} sprint={s} />
					))}
				</details>
			)}
			{history.length > 0 && (
				<details>
					<summary className={moreClass}>
						Sprint history ({history.length})
					</summary>
					{history.map((s) => (
						<SprintLink key={s.id} sprint={s} />
					))}
				</details>
			)}
		</section>
	);
}
