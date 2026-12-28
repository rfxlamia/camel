import { useId } from "react";
import { EndedSprint } from "./EndedSprint";
import { TrackerSprintTrends } from "./TrackerSprintTrends";
import type { TrendSprint } from "./trackerSprintApi";
import type { TrackerSprint } from "./trackerTypes";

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
