import { ChevronRight } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import { api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { describeEndedTotal } from "./estimateTime";
import { SprintDetailPopover } from "./SprintDetailPopover";
import { SprintTasksList } from "./SprintTasksList";
import { TrackerBurndown } from "./TrackerBurndown";
import { plannedDates } from "./TrackerSprintSection";
import { doneTime, TrackerSprintTrends } from "./TrackerSprintTrends";
import type { SprintHistory, TrendSprint } from "./trackerSprintApi";
import type { TrackerSprint } from "./trackerTypes";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
const minute = new Intl.DateTimeFormat("en-GB", {
	dateStyle: "medium",
	timeStyle: "short",
});
/** In the reader's own time zone. */
const format = (moment: string | null, how: Intl.DateTimeFormat) =>
	moment ? how.format(new Date(moment)) : "";

function EndedSprint({
	result,
	time,
	reportView,
	workspaceId,
	sprint,
}: {
	workspaceId: number;
	sprint: TrackerSprint;
	result?: TrendSprint;
	time: boolean;
	reportView: boolean;
}) {
	const bodyId = useId();
	const rowRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const close = useCallback(() => setOpen(false), []);
	/** Kept once it is there: an ended sprint never changes. */
	const [history, setHistory] = useState<SprintHistory | null>(null);
	const { tasks, estimate } = history ?? {};
	const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

	const load = async () => {
		setState("loading");
		try {
			setHistory(await api.getSprintHistory(workspaceId, sprint.id));
			setState("idle");
		} catch {
			setState("failed");
		}
	};
	const toggle = () => {
		setOpen(!open);
		if (!open && !tasks && state !== "loading") void load();
	};

	return (
		<li
			className={
				reportView
					? "[&>button]:gap-x-4 [&>button]:py-3 [&>button:hover]:bg-subtle [&>button]:px-0 [&>div]:border-0 [&>div]:pt-0 [&>button>span]:text-sm [&_dl]:text-sm"
					: "rounded-lg border border-line bg-surface shadow-sm"
			}
		>
			<button
				ref={rowRef}
				type="button"
				aria-expanded={open}
				aria-controls={open ? bodyId : undefined}
				onClick={toggle}
				className="flex w-full cursor-pointer flex-wrap items-center gap-x-2 rounded-lg px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 any-pointer-coarse:min-h-11 md:px-4"
			>
				<ChevronRight
					size={14}
					aria-hidden
					className={`shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
				/>
				<span className="min-w-0 font-bold text-content text-sm wrap-anywhere">
					{sprint.name}
				</span>
				<span className="text-muted text-xs tabular-nums">
					Ended {format(sprint.endedAt, day)}
				</span>
				{result && (
					<>
						{result.endedEarly && (
							<span className="font-medium text-cat-peach-700">
								Ended early
							</span>
						)}
						<span className="ml-auto flex flex-wrap items-center gap-x-4 tabular-nums">
							<strong className="text-cat-mint-700">
								{result.completed} {result.completed === 1 ? "task" : "tasks"}{" "}
								done
							</strong>
							{time && (
								<span className="text-label">
									{result.effort
										? `Estimated effort ${doneTime(result.effort)}`
										: "No estimate"}
								</span>
							)}
						</span>
					</>
				)}
			</button>
			{reportView ? (
				<SprintDetailPopover
					open={open}
					anchorRef={rowRef}
					onClose={close}
					id={bodyId}
					label={`${sprint.name} details`}
				>
					<div
						id={reportView ? undefined : bodyId}
						className={
							reportView ? undefined : "border-line border-t px-3 py-3 md:px-4"
						}
					>
						{reportView && (
							<p className="mb-2 font-semibold text-strong">{sprint.name}</p>
						)}
						{sprint.goal && (
							<p className="mb-2 max-w-prose whitespace-pre-wrap text-content text-sm wrap-anywhere">
								{sprint.goal}
							</p>
						)}
						<dl className="grid w-fit grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs tabular-nums [&_dd]:text-content [&_dt]:text-muted">
							<dt>Planned</dt>
							<dd>{plannedDates(sprint)}</dd>
							<dt>Started</dt>
							<dd>{format(sprint.startedAt, minute)}</dd>
							<dt>Ended</dt>
							<dd>{format(sprint.endedAt, minute)}</dd>
							{estimate && (
								<>
									<dt>Estimate at the start</dt>
									<dd>{describeEndedTotal(estimate.start)}</dd>
									<dt>Estimate at the end</dt>
									<dd>{describeEndedTotal(estimate.end)}</dd>
								</>
							)}
						</dl>
						<div className="mt-3">
							<TrackerBurndown
								earlyLabelShown={result?.endedEarly}
								reportView={reportView}
								workspaceId={workspaceId}
								sprintId={sprint.id}
								sprintName={sprint.name}
								ended
								signals={[]}
							/>
						</div>
						{state === "loading" && (
							<p className="mt-3 text-muted text-sm">Loading…</p>
						)}
						{state === "failed" && (
							<div
								role="alert"
								className="mt-3 flex flex-wrap items-center gap-3 text-sm"
							>
								<p className="text-error-700">
									Couldn't load this sprint's tasks.
								</p>
								<button
									type="button"
									aria-label={`Try again to load ${sprint.name}`}
									onClick={() => void load()}
									className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
								>
									Try again
								</button>
							</div>
						)}
						{tasks?.length === 0 && (
							<p className="mt-3 text-muted text-sm">
								This sprint had no tasks.
							</p>
						)}
						{reportView && tasks && tasks.length > 0 && (
							<h4 className="mt-6 border-t border-line pt-4 text-sm font-semibold text-strong">
								Sprint tasks
							</h4>
						)}
						{tasks && tasks.length > 0 && (
							<SprintTasksList
								tasks={tasks}
								sprintName={sprint.name}
								limited={reportView}
							/>
						)}
					</div>
				</SprintDetailPopover>
			) : (
				open && (
					<div
						id={reportView ? undefined : bodyId}
						className={
							reportView ? undefined : "border-line border-t px-3 py-3 md:px-4"
						}
					>
						{reportView && (
							<p className="mb-2 font-semibold text-strong">{sprint.name}</p>
						)}
						{sprint.goal && (
							<p className="mb-2 max-w-prose whitespace-pre-wrap text-content text-sm wrap-anywhere">
								{sprint.goal}
							</p>
						)}
						<dl className="grid w-fit grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs tabular-nums [&_dd]:text-content [&_dt]:text-muted">
							<dt>Planned</dt>
							<dd>{plannedDates(sprint)}</dd>
							<dt>Started</dt>
							<dd>{format(sprint.startedAt, minute)}</dd>
							<dt>Ended</dt>
							<dd>{format(sprint.endedAt, minute)}</dd>
							{estimate && (
								<>
									<dt>Estimate at the start</dt>
									<dd>{describeEndedTotal(estimate.start)}</dd>
									<dt>Estimate at the end</dt>
									<dd>{describeEndedTotal(estimate.end)}</dd>
								</>
							)}
						</dl>
						<div className="mt-3">
							<TrackerBurndown
								earlyLabelShown={result?.endedEarly}
								reportView={reportView}
								workspaceId={workspaceId}
								sprintId={sprint.id}
								sprintName={sprint.name}
								ended
								signals={[]}
							/>
						</div>
						{state === "loading" && (
							<p className="mt-3 text-muted text-sm">Loading…</p>
						)}
						{state === "failed" && (
							<div
								role="alert"
								className="mt-3 flex flex-wrap items-center gap-3 text-sm"
							>
								<p className="text-error-700">
									Couldn't load this sprint's tasks.
								</p>
								<button
									type="button"
									aria-label={`Try again to load ${sprint.name}`}
									onClick={() => void load()}
									className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
								>
									Try again
								</button>
							</div>
						)}
						{tasks?.length === 0 && (
							<p className="mt-3 text-muted text-sm">
								This sprint had no tasks.
							</p>
						)}
						{reportView && tasks && tasks.length > 0 && (
							<h4 className="mt-6 border-t border-line pt-4 text-sm font-semibold text-strong">
								Sprint tasks
							</h4>
						)}
						{tasks && tasks.length > 0 && (
							<SprintTasksList
								tasks={tasks}
								sprintName={sprint.name}
								limited={reportView}
							/>
						)}
					</div>
				)
			)}
		</li>
	);
}

/** What the project's ended sprints achieved, latest first; nothing without any. */
export function TrackerEndedSprints({
	workspaceId,
	sprints,
	estimatesOn,
	reportView = false,
}: {
	workspaceId: number;
	/** All sprints of the project, in the server's order. */
	sprints: TrackerSprint[];
	estimatesOn: boolean;
	reportView?: boolean;
}) {
	const headingId = useId();
	const ended = sprints.filter((sprint) => sprint.state === "ended");
	if (ended.length === 0) return null;
	const history = (results: TrendSprint[] = [], time = false) => (
		<ul className="flex flex-col gap-3">
			{ended.map((sprint) => (
				<EndedSprint
					result={results.find((r) => r.id === sprint.id)}
					time={time}
					reportView={reportView}
					key={sprint.id}
					workspaceId={workspaceId}
					sprint={sprint}
				/>
			))}
		</ul>
	);
	return (
		<section
			aria-labelledby={headingId}
			className={
				reportView ? "flex min-w-0 flex-col gap-3" : "mt-5 flex flex-col gap-3"
			}
		>
			<h2
				id={headingId}
				className={
					reportView
						? "font-semibold text-strong text-[1.125rem]"
						: "font-bold text-content text-md"
				}
			>
				{reportView ? "Sprint history" : "Ended sprints"}
			</h2>
			<TrackerSprintTrends
				renderHistory={reportView ? history : undefined}
				workspaceId={workspaceId}
				projectId={ended[0].projectId}
				endedIds={ended.map(({ id }) => id).join(",")}
				estimatesOn={estimatesOn}
			/>
			{!reportView && history()}
		</section>
	);
}
