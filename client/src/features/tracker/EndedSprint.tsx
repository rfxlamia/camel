import { ChevronRight } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import { api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { describeEndedTotal } from "./estimateTime";
import { SprintDetail } from "./SprintDetail";
import { SprintDetailPopover } from "./SprintDetailPopover";
import { SprintTasksList } from "./SprintTasksList";
import { TrackerBurndown } from "./TrackerBurndown";
import { plannedDates } from "./TrackerSprintSection";
import { doneTime } from "./TrackerSprintTrends";
import type { SprintHistory, TrendSprint } from "./trackerSprintApi";
import type { TrackerSprint } from "./trackerTypes";

const day = { day: "numeric", month: "short", year: "numeric" } as const;
/** Names the zone, because it may not be the reader's. */
const minute = {
	...day,
	hour: "2-digit",
	minute: "2-digit",
	timeZoneName: "short",
} as const;
function formatter(how: typeof day | typeof minute, timeZone: string) {
	try {
		return new Intl.DateTimeFormat("en-GB", { ...how, timeZone });
	} catch {
		// An older browser may not know the zone.
		return new Intl.DateTimeFormat("en-GB", { ...how, timeZone: "UTC" });
	}
}
/** In the sprint's zone, so that its days match the trends and burndown (#576). */
const format = (
	moment: string | null,
	how: typeof day | typeof minute,
	zone: string | null,
) => (moment ? formatter(how, zone ?? "UTC").format(new Date(moment)) : "");

export function EndedSprint({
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
					? "[&>button]:gap-x-4 [&>button]:py-2 [&>button:hover]:bg-subtle [&>button]:px-0 [&>div]:border-0 [&>div]:pt-0 [&>button>span]:text-sm [&_dl]:text-sm"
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
				<span
					className={`text-muted text-xs tabular-nums ${reportView ? "sr-only" : ""}`}
				>
					Ended {format(sprint.endedAt, day, sprint.timeZone)}
				</span>
				{result && (
					<>
						{result.endedEarly && (
							<span
								className={`font-medium text-cat-peach-700 ${reportView ? "sr-only" : ""}`}
							>
								Ended early
							</span>
						)}
						<span
							className={`ml-auto flex flex-wrap items-center gap-x-4 tabular-nums ${reportView ? "sr-only" : ""}`}
						>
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
					<SprintDetail
						workspaceId={workspaceId}
						sprintId={sprint.id}
						name={sprint.name}
						goal={sprint.goal}
						endedEarly={result?.endedEarly}
						facts={[
							{ label: "Planned", value: plannedDates(sprint) },
							{
								label: "Started",
								value: format(sprint.startedAt, minute, sprint.timeZone),
							},
							{
								label: "Ended",
								value: format(sprint.endedAt, minute, sprint.timeZone),
							},
							...(estimate
								? [
										{
											label: "Estimate at the start",
											value: describeEndedTotal(estimate.start),
										},
										{
											label: "Estimate at the end",
											value: describeEndedTotal(estimate.end),
										},
									]
								: []),
						]}
						tasks={tasks}
						state={state}
						onRetry={() => void load()}
					/>
				</SprintDetailPopover>
			) : (
				open && (
					<div id={bodyId} className="border-line border-t px-3 py-3 md:px-4">
						{sprint.goal && (
							<p className="mb-2 max-w-prose whitespace-pre-wrap text-content text-sm wrap-anywhere">
								{sprint.goal}
							</p>
						)}
						<dl className="grid w-fit grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs tabular-nums [&_dd]:text-content [&_dt]:text-muted">
							<dt>Planned</dt>
							<dd>{plannedDates(sprint)}</dd>
							<dt>Started</dt>
							<dd>{format(sprint.startedAt, minute, sprint.timeZone)}</dd>
							<dt>Ended</dt>
							<dd>{format(sprint.endedAt, minute, sprint.timeZone)}</dd>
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
						{tasks && tasks.length > 0 && (
							<SprintTasksList
								tasks={tasks}
								sprintName={sprint.name}
								limited={false}
							/>
						)}
					</div>
				)
			)}
		</li>
	);
}
