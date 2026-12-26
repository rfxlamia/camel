import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError, api } from "../../api";
import { formatDueRange } from "../../shared/boardViewUtils";
import type { ShowToast } from "../../shared/ToastContext";
import { rollup } from "../../shared/trackerRollup";
import { FormField, Textarea } from "../../shared/ui";
import { ProjectActivity } from "./ProjectActivity";
import TrackerProgressBar from "./TrackerProgressBar";
import { TrackerSprintReport } from "./TrackerSprintReport";
import { primaryButtonClass } from "./trackerDialogButtons";
import type {
	TrackerEpic,
	TrackerItem,
	TrackerProject,
	TrackerSprint,
} from "./trackerTypes";

interface Props {
	project: TrackerProject;
	/** Loaded project items from before the epic and sprint filters. */
	items: TrackerItem[];
	epics?: TrackerEpic[];
	sprints?: TrackerSprint[];
	workspaceId?: number | null;
	onSaved?: (updated: TrackerProject) => void;
	onReload?: () => Promise<unknown> | void;
	onRefusal?: (err: unknown) => Promise<boolean>;
	showToast?: ShowToast;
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
export function ProjectOverview({
	project,
	items,
	epics = [],
	sprints = [],
	workspaceId,
	onSaved,
	onReload,
	onRefusal,
	showToast,
}: Props) {
	const description = project.description ?? "";
	const [draft, setDraft] = useState(description);
	const draftRef = useRef(draft);
	const baselineRef = useRef(description);
	const lastPropRef = useRef(description);
	const seenIdRef = useRef(project.id);
	const renderedIdRef = useRef(project.id);
	const savingRef = useRef(false);
	const fieldId = useId();
	draftRef.current = draft;
	renderedIdRef.current = project.id;

	if (seenIdRef.current !== project.id) {
		seenIdRef.current = project.id;
		lastPropRef.current = description;
		baselineRef.current = description;
		if (draft !== description) setDraft(description);
	} else if (lastPropRef.current !== description) {
		const previous = baselineRef.current;
		lastPropRef.current = description;
		baselineRef.current = description;
		if (draft === previous) setDraft(description);
	}

	const dates = formatDueRange(project.startDate, project.endDate);
	const planningOn = project.sprintsEnabled === true;
	const sprintWorkspaceId =
		typeof workspaceId === "number" ? workspaceId : null;
	const runningReports =
		planningOn && sprintWorkspaceId !== null
			? sprints.filter((sprint) => sprint.state === "running")
			: [];
	const sprintNames = sprints.filter(
		(sprint) =>
			sprint.state === "ended" || (planningOn && sprint.state === "planned"),
	);
	const managers = (project.managers ?? []).map((manager) => ({
		id: manager.userId,
		displayName: manager.displayName,
	}));

	const save = async () => {
		if (workspaceId == null || savingRef.current) return;
		const savedId = project.id;
		const sent = draftRef.current;
		savingRef.current = true;
		try {
			const updated = await api.updateTrackerProject(workspaceId, savedId, {
				name: project.name,
				version: project.version,
				description: sent,
			});
			if (renderedIdRef.current === savedId) {
				baselineRef.current = updated.description ?? "";
				if (draftRef.current === sent) setDraft(updated.description ?? "");
			}
			onSaved?.(updated);
		} catch (err) {
			if (err instanceof ApiError && err.code === "version_conflict") {
				showToast?.(
					"Someone else updated this project first — refreshed.",
					"warning",
				);
				await onReload?.();
			} else if (!(await onRefusal?.(err))) {
				const message =
					err instanceof ApiError && err.status >= 400 && err.status < 500
						? err.message
						: "Couldn't save the description. Check your connection and try again.";
				showToast?.(message, "error");
			}
		} finally {
			savingRef.current = false;
		}
	};

	return (
		<div className="flex flex-col gap-6 px-4 py-4 md:px-6">
			{project.canManage === true ? (
				<div className="flex max-w-prose flex-col items-start gap-2">
					<FormField id={fieldId} label="Description">
						{(field) => (
							<Textarea
								{...field}
								value={draft}
								rows={4}
								onChange={(event) => setDraft(event.target.value)}
								className="w-full"
							/>
						)}
					</FormField>
					<button
						type="button"
						className={primaryButtonClass}
						onClick={() => void save()}
					>
						Save description
					</button>
				</div>
			) : (
				<section aria-label="Description">
					<p
						className={`max-w-prose whitespace-pre-wrap text-sm wrap-anywhere ${description ? "text-content" : "text-muted"}`}
					>
						{description || "No description yet."}
					</p>
				</section>
			)}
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
			{epics.length > 0 && (
				<section aria-label="Epics" className="flex flex-col gap-2">
					<h2 className="font-medium text-content text-sm">Epics</h2>
					<ul className="flex flex-col gap-3">
						{epics.map((epic) => (
							<li key={epic.id} className="flex max-w-sm flex-col gap-1">
								<Link
									to={`?view=list&epic=${epic.id}`}
									className="rounded-sm text-content text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
								>
									{epic.key} {epic.title}
								</Link>
								<TrackerProgressBar
									rollup={rollup(
										items.filter((item) => item.epicId === epic.id),
									)}
								/>
							</li>
						))}
					</ul>
				</section>
			)}
			{project.phases.length > 0 && (
				<section aria-label="Phases" className="flex flex-col gap-2">
					<h2 className="font-medium text-content text-sm">Phases</h2>
					<ul className="flex flex-col gap-3">
						{project.phases.map((phase) => {
							const dates = formatDueRange(phase.startDate, phase.endDate);
							return (
								<li key={phase.id} className="flex max-w-sm flex-col gap-1">
									<Link
										to="?view=timeline"
										className="rounded-sm text-content text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
									>
										{phase.name}
									</Link>
									{dates !== null && (
										<p className="text-content text-sm">{dates}</p>
									)}
									<TrackerProgressBar
										rollup={rollup(
											items.filter((item) => item.phaseId === phase.id),
										)}
									/>
								</li>
							);
						})}
					</ul>
				</section>
			)}
			{(runningReports.length > 0 || sprintNames.length > 0) && (
				<section aria-label="Sprints" className="flex flex-col gap-2">
					<h2 className="font-medium text-content text-sm">Sprints</h2>
					{runningReports.map((sprint) =>
						sprintWorkspaceId === null ? null : (
							<TrackerSprintReport
								key={sprint.id}
								workspaceId={sprintWorkspaceId}
								sprintId={sprint.id}
								signals={[sprint.version]}
							/>
						),
					)}
					{sprintNames.length > 0 && (
						<ul className="flex flex-col gap-1">
							{sprintNames.map((sprint) => (
								<li key={sprint.id}>
									<Link
										to="?view=planning"
										className="rounded-sm text-content text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
									>
										{sprint.name}
									</Link>
								</li>
							))}
						</ul>
					)}
				</section>
			)}
			<ProjectActivity workspaceId={sprintWorkspaceId} projectId={project.id} />
		</div>
	);
}
