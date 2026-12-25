import { formatDueRange } from "../../shared/boardViewUtils";
import { rollup } from "../../shared/trackerRollup";
import TrackerProgressBar from "./TrackerProgressBar";
import type { TrackerItem, TrackerProject } from "./trackerTypes";

interface Props {
	project: TrackerProject;
	/** Loaded project items from before the epic and sprint filters. */
	items: TrackerItem[];
}

/** One row per assignee id, in the order the items first name them. */
function assigneesOf(items: TrackerItem[]) {
	const seen = new Set<number>();
	const people: { id: number; displayName: string }[] = [];
	for (const item of items) {
		for (const person of item.assignees) {
			if (seen.has(person.id)) continue;
			seen.add(person.id);
			people.push({ id: person.id, displayName: person.displayName });
		}
	}
	return people;
}

function Names({
	label,
	names,
	empty,
}: {
	label: string;
	names: { id: number; displayName: string }[];
	empty: string;
}) {
	return (
		<section aria-label={label} className="flex flex-col gap-1">
			<h2 className="font-medium text-content text-sm">{label}</h2>
			{names.length === 0 ? (
				<p className="text-muted text-sm">{empty}</p>
			) : (
				<ul className="text-content text-sm">
					{names.map((person) => (
						<li key={person.id}>{person.displayName}</li>
					))}
				</ul>
			)}
		</section>
	);
}

/** Facts of one project: dates, people, description, and the existing rollup. */
export function ProjectOverview({ project, items }: Props) {
	const dates = formatDueRange(project.startDate, project.endDate);
	const description = project.description ?? "";
	const managers = (project.managers ?? []).map((manager) => ({
		id: manager.userId,
		displayName: manager.displayName,
	}));

	return (
		<div className="flex flex-col gap-6 px-4 py-4 md:px-6">
			<section aria-label="Description">
				<p
					className={`max-w-prose whitespace-pre-wrap text-sm wrap-anywhere ${description ? "text-content" : "text-muted"}`}
				>
					{description || "No description yet."}
				</p>
			</section>
			{dates !== null && (
				<section aria-label="Dates">
					<p className="text-content text-sm">{dates}</p>
				</section>
			)}
			<Names
				label="Project managers"
				names={managers}
				empty="No project manager yet."
			/>
			<Names
				label="Assignees"
				names={assigneesOf(items)}
				empty="No one is assigned yet."
			/>
			<section aria-label="Progress" className="max-w-sm">
				<TrackerProgressBar rollup={rollup(items)} />
			</section>
		</div>
	);
}
