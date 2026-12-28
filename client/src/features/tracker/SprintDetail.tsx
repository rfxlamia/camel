import { buttonSecondaryClass } from "../../shared/atomClasses";
import { Chip } from "./ReportKpi";
import { SprintTasksList } from "./SprintTasksList";
import { TrackerBurndown } from "./TrackerBurndown";
import type { SprintHistoryTask } from "./trackerSprintApi";

/** One ended sprint in the Reports panel: who it was, its dates, its charts, its tasks. */
export function SprintDetail({
	workspaceId,
	sprintId,
	name,
	goal,
	endedEarly,
	facts,
	tasks,
	state,
	onRetry,
}: {
	workspaceId: number;
	sprintId: number;
	name: string;
	goal: string | null;
	endedEarly?: boolean;
	facts: { label: string; value: string }[];
	tasks?: SprintHistoryTask[];
	state: "idle" | "loading" | "failed";
	onRetry: () => void;
}) {
	return (
		<div className="grid gap-4 [&_h2]:min-h-0 [&_h2]:font-semibold [&_h2]:text-[15px] [&_h2]:text-strong [&_h2]:tracking-tight">
			<header>
				<div className="flex flex-wrap items-center gap-2">
					<p className="font-semibold text-[18px] text-strong tracking-tight wrap-anywhere">
						{name}
					</p>
					{endedEarly && <Chip tone="warn">Ended early</Chip>}
				</div>
				{goal && (
					<p className="mt-1 whitespace-pre-wrap text-label wrap-anywhere">
						{goal}
					</p>
				)}
			</header>
			<dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-3 rounded-lg bg-subtle p-4 tabular-nums">
				{facts.map(({ label, value }) => (
					<div key={label}>
						<dt className="text-sm text-label">{label}</dt>
						<dd className="mt-0.5 font-semibold text-strong">{value}</dd>
					</div>
				))}
			</dl>
			<TrackerBurndown
				earlyLabelShown={endedEarly}
				reportView
				workspaceId={workspaceId}
				sprintId={sprintId}
				sprintName={name}
				ended
				signals={[]}
				slots={({ chart, changes }) => (
					<>
						<section className="border-line border-t pt-4">{chart}</section>
						{changes && (
							<section className="flex border-line border-t pt-4">
								{changes}
							</section>
						)}
					</>
				)}
			/>
			{state === "loading" && <p className="text-label">Loading…</p>}
			{state === "failed" && (
				<div role="alert" className="flex flex-wrap items-center gap-3">
					<p className="text-error-700">Couldn't load this sprint's tasks.</p>
					<button
						type="button"
						aria-label={`Try again to load ${name}`}
						onClick={onRetry}
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
					>
						Try again
					</button>
				</div>
			)}
			{tasks?.length === 0 && (
				<p className="text-label">This sprint had no tasks.</p>
			)}
			{tasks && tasks.length > 0 && (
				<section className="border-line border-t pt-4">
					<h2>Sprint tasks</h2>
					<SprintTasksList tasks={tasks} sprintName={name} limited />
				</section>
			)}
		</div>
	);
}
