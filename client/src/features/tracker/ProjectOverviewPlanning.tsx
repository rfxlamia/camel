import { ChevronRight, Flag } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { formatDueRange } from "../../shared/boardViewUtils";
import { type RollupResult, rollup } from "../../shared/trackerRollup";
import { EpicMark, findEpics } from "./EpicList";
import { EPIC_STATES } from "./epicState";
import { OverviewHistory, OverviewTaskRows } from "./OverviewTaskRows";
import TrackerProgressBar from "./TrackerProgressBar";
import type {
	TrackerEpic,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { useSprintReport } from "./useSprintReport";

const moreClass = "cursor-pointer py-2 text-sm text-muted hover:text-content";

function SummaryRow({
	icon,
	name,
	status,
	meta,
	progress,
	planning = "?view=planning",
	children,
}: {
	icon: ReactNode;
	name: string;
	status: string;
	meta?: ReactNode;
	progress?: RollupResult;
	planning?: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const id = useId();
	return (
		<li>
			<div className="relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-2 text-sm hover:bg-neutral-100">
				<div className="min-w-0 flex-[1_1_14rem]">
					<button
						type="button"
						aria-expanded={open}
						aria-describedby={id}
						onClick={() => setOpen(!open)}
						className="flex w-full cursor-pointer items-center gap-2 text-left font-medium after:absolute after:inset-0 focus-visible:outline-focus"
					>
						<ChevronRight
							size={14}
							aria-hidden
							className={`shrink-0 text-muted ${open ? "rotate-90" : ""}`}
						/>
						{icon}
						<span className="wrap-anywhere">{name}</span>
					</button>
					{meta && <div className="pl-[46px] text-xs text-muted">{meta}</div>}
				</div>
				<div
					id={id}
					className="flex max-w-full flex-wrap items-center gap-x-3 text-xs text-muted"
				>
					<span className="w-20">{status}</span>
					{progress && (
						<div className="flex w-44 max-w-full items-center gap-3">
							{progress.kind === "percent" && (
								<span className="tabular-nums">
									{progress.completed}/{progress.total}
								</span>
							)}
							<div className="min-w-0 flex-1">
								<TrackerProgressBar rollup={progress} />
							</div>
						</div>
					)}
				</div>
			</div>
			{open && (
				<div className="ml-2 border-l border-neutral-200 pb-2 pl-4">
					{children}
					<Link
						to={planning}
						className="inline-block py-1 text-xs font-medium text-primary-700 hover:underline"
					>
						Open in Planning
					</Link>
				</div>
			)}
		</li>
	);
}

export function OverviewEpics({
	epics,
	items,
	statuses,
}: {
	epics: TrackerEpic[];
	items: WorkItem[];
	statuses: TrackerVocabulary[];
}) {
	if (!epics.length) return null;
	const sorted = findEpics(epics, "");
	const rows = (entries: TrackerEpic[]) => (
		<ul>
			{entries.map((epic) => {
				const tasks = items.filter(
					(item) => !item.parent && item.epicId === epic.id,
				);
				return (
					<SummaryRow
						key={epic.id}
						name={`${epic.key} ${epic.title}`}
						icon={<EpicMark id={epic.id} />}
						status={
							EPIC_STATES.find((option) => option.value === epic.state)
								?.label ?? ""
						}
						progress={rollup(tasks)}
						planning={`?view=planning&epic=${epic.id}`}
					>
						<OverviewTaskRows tasks={tasks} statuses={statuses} />
					</SummaryRow>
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

const flag = <Flag size={16} aria-hidden className="shrink-0 text-muted" />;
function ActiveSprint({
	sprint,
	workspaceId,
	tasks,
	statuses,
}: {
	sprint: TrackerSprint;
	workspaceId: number;
	tasks: WorkItem[];
	statuses: TrackerVocabulary[];
}) {
	const { report, failed, retry } = useSprintReport(workspaceId, sprint.id, [
		sprint.version,
		tasks.map((t) => t.id + "-" + t.version).join(","),
	]);
	const dates = formatDueRange(sprint.startDate, sprint.endDate);
	const { remaining, overdueBy } = report?.days ?? {};
	const days = overdueBy || remaining;
	const time =
		days === undefined
			? null
			: `${overdueBy ? "Overdue by " : ""}${days} ${days === 1 ? "day" : "days"}${overdueBy ? "" : " left"}`;
	const p = report?.progress;
	return (
		<>
			<SummaryRow
				name={sprint.name}
				icon={flag}
				status="Active"
				meta={
					<>
						{dates}
						{dates && time ? " · " : null}
						<span className={overdueBy ? "text-error-900" : ""}>{time}</span>
					</>
				}
				progress={
					p && p.percent !== null
						? {
								kind: "percent",
								completed: p.completed,
								total: p.eligible,
								ratio: p.percent / 100,
							}
						: p
							? rollup(tasks)
							: undefined
				}
			>
				<OverviewTaskRows tasks={tasks} statuses={statuses} />
			</SummaryRow>
			{failed && (
				<li role="alert" className="text-sm">
					Couldn't load the sprint's progress.{" "}
					<button type="button" onClick={retry} className="text-primary-700">
						Try again
					</button>
				</li>
			)}
		</>
	);
}

export function OverviewSprints({
	sprints,
	enabled,
	workspaceId,
	items,
	statuses,
}: {
	sprints: TrackerSprint[];
	enabled: boolean;
	workspaceId: number | null;
	items: WorkItem[];
	statuses: TrackerVocabulary[];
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
	const row = (sprint: TrackerSprint) => {
		const tasks = items.filter(
			(item) => !item.parent && item.sprintId === sprint.id,
		);
		if (sprint.state === "running" && workspaceId !== null)
			return (
				<ActiveSprint
					key={sprint.id}
					sprint={sprint}
					workspaceId={workspaceId}
					tasks={tasks}
					statuses={statuses}
				/>
			);
		const ended = sprint.state === "ended";
		return (
			<SummaryRow
				key={sprint.id}
				name={sprint.name}
				icon={flag}
				status={
					ended ? "Ended" : sprint.state === "running" ? "Active" : "Upcoming"
				}
				meta={formatDueRange(sprint.startDate, sprint.endDate)}
				progress={ended ? undefined : rollup(tasks)}
			>
				{ended ? (
					workspaceId === null ? (
						"History unavailable"
					) : (
						<OverviewHistory workspaceId={workspaceId} id={sprint.id} />
					)
				) : (
					<OverviewTaskRows tasks={tasks} statuses={statuses} />
				)}
			</SummaryRow>
		);
	};
	return (
		<section
			aria-label="Sprints"
			className="space-y-2 border-b border-neutral-200 pb-4"
		>
			<h2 className="font-semibold">Sprints</h2>
			<ul>
				{active && row(active)}
				{planned[0] && row(planned[0])}
			</ul>
			{planned.length > 1 && (
				<details>
					<summary className={moreClass}>
						More upcoming sprints ({planned.length - 1})
					</summary>
					<ul>{planned.slice(1).map(row)}</ul>
				</details>
			)}
			{history.length > 0 && (
				<details>
					<summary className={moreClass}>
						Sprint history ({history.length})
					</summary>
					<ul>{history.map(row)}</ul>
				</details>
			)}
		</section>
	);
}
