import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError, api } from "../../api";
import { formatDueRange } from "../../shared/boardViewUtils";
import type { ShowToast } from "../../shared/ToastContext";
import { rollup } from "../../shared/trackerRollup";
import { FormField, Textarea } from "../../shared/ui";
import { ProjectActivity } from "./ProjectActivity";
import { ProjectDetails, ProjectProgress } from "./ProjectOverviewSummary";
import TrackerProgressBar from "./TrackerProgressBar";
import { TrackerSprintReport } from "./TrackerSprintReport";
import type {
	TrackerEpic,
	TrackerItem,
	TrackerProject,
	TrackerSprint,
} from "./trackerTypes";

function focusEditor(node: HTMLTextAreaElement | null) {
	node?.focus();
}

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
	const [editing, setEditing] = useState(false);
	const [saving, setSaving] = useState(false);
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
		setEditing(false);
		lastPropRef.current = description;
		baselineRef.current = description;
		if (draft !== description) setDraft(description);
	} else if (lastPropRef.current !== description) {
		const previous = baselineRef.current;
		lastPropRef.current = description;
		baselineRef.current = description;
		if (draft === previous) setDraft(description);
	}

	const planningOn = project.sprintsEnabled === true;
	const sprintWorkspaceId =
		typeof workspaceId === "number" ? workspaceId : null;
	const runningReports =
		planningOn && sprintWorkspaceId !== null
			? sprints.filter((sprint) => sprint.state === "running")
			: [];
	const sprintNames = sprints.filter(
		(sprint) => sprint.state === "ended" || planningOn,
	);
	const save = async () => {
		if (workspaceId == null || savingRef.current) return;
		const savedId = project.id;
		const sent = draftRef.current;
		savingRef.current = true;
		setSaving(true);
		try {
			const updated = await api.updateTrackerProject(workspaceId, savedId, {
				name: project.name,
				version: project.version,
				description: sent,
			});
			if (renderedIdRef.current === savedId) {
				baselineRef.current = updated.description ?? "";
				if (draftRef.current === sent) {
					setDraft(updated.description ?? "");
					setEditing(false);
				}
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
			setSaving(false);
		}
	};

	return (
		<div className="grid grid-cols-1 gap-7 px-4 py-5 text-content md:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)] lg:gap-x-10">
			<div className="min-w-0 space-y-7">
				<ProjectProgress items={items} />
				<section aria-label="Description" className="grid min-w-0 gap-2">
					{project.canManage && editing ? (
						<>
							<FormField id={fieldId} label="Description">
								{(field) => (
									<Textarea
										{...field}
										ref={focusEditor}
										value={draft}
										rows={4}
										onChange={(event) => setDraft(event.target.value)}
										className="w-full"
									/>
								)}
							</FormField>
							<div className="flex items-center gap-3 text-sm">
								<button
									type="button"
									disabled={saving || workspaceId == null}
									className="py-1 font-medium text-primary-700 hover:underline disabled:opacity-50"
									onClick={() => void save()}
								>
									{saving ? "Saving…" : "Save description"}
								</button>
								<button
									type="button"
									disabled={saving}
									className="py-1 text-muted hover:text-content disabled:opacity-50"
									onClick={() => {
										setDraft(baselineRef.current);
										setEditing(false);
									}}
								>
									Cancel
								</button>
							</div>
						</>
					) : (
						<>
							<h2 className="font-semibold">Description</h2>
							{project.canManage ? (
								<button
									type="button"
									aria-label="Edit description"
									aria-describedby={fieldId}
									className={`-mx-2 rounded-sm px-2 py-1 text-left text-sm whitespace-pre-wrap wrap-anywhere hover:bg-neutral-100 focus-visible:outline-focus ${draft ? "text-content" : "text-muted"}`}
									onClick={() => setEditing(true)}
								>
									<span id={fieldId}>
										{draft || "Add a project description…"}
									</span>
								</button>
							) : (
								<p
									className={`whitespace-pre-wrap text-sm wrap-anywhere ${description ? "text-content" : "text-muted"}`}
								>
									{description || "No description yet."}
								</p>
							)}
						</>
					)}
				</section>
			</div>
			<ProjectDetails project={project} items={items} />
			<div className="min-w-0 space-y-6 border-t border-neutral-200 pt-5 lg:col-start-1">
				{epics.length > 0 && (
					<section aria-label="Epics" className="flex flex-col gap-2">
						<h2 className="font-medium text-content text-sm">Epics</h2>
						<ul className="flex flex-col gap-3">
							{epics.map((epic) => (
								<li key={epic.id} className="flex max-w-sm flex-col gap-1">
									<Link
										to={`?view=planning&epic=${epic.id}`}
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
				<ProjectActivity
					workspaceId={sprintWorkspaceId}
					projectId={project.id}
				/>
			</div>
		</div>
	);
}
