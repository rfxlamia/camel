import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError, api } from "../../api";
import { formatDueRange } from "../../shared/boardViewUtils";
import type { ShowToast } from "../../shared/ToastContext";
import { rollup } from "../../shared/trackerRollup";
import { FormField, Textarea } from "../../shared/ui";

import { ProjectAttention } from "./ProjectAttention";
import { OverviewEpics, OverviewSprints } from "./ProjectOverviewPlanning";
import { ProjectDetails, ProjectProgress } from "./ProjectOverviewSummary";
import TrackerProgressBar from "./TrackerProgressBar";
import type {
	TrackerEpic,
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";

function focusEditor(node: HTMLTextAreaElement | null) {
	node?.focus();
}

interface Props {
	project: TrackerProject;
	/** Loaded project items from before the epic and sprint filters. */
	items: WorkItem[];
	statuses: TrackerVocabulary[];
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
	statuses,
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
		<div className="grid grid-cols-1 items-start gap-6 px-4 py-4 text-content md:px-6 @min-[54rem]/project:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @min-[54rem]/project:gap-8 [&_h2]:text-[1.125rem] [&_h2]:leading-6">
			<div className="min-w-0 space-y-5">
				<ProjectProgress items={items} />
				{workspaceId != null && items.length > 0 && (
					<ProjectAttention
						key={`${workspaceId}-${project.id}`}
						workspaceId={workspaceId}
						project={project}
						items={items}
					/>
				)}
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
									className="py-1 text-neutral-700 hover:text-content disabled:opacity-50"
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
							{(project.canManage ? draft : description) && (
								<h2 className="font-semibold">Description</h2>
							)}
							{project.canManage ? (
								<button
									type="button"
									aria-label="Edit description"
									aria-describedby={fieldId}
									className={`-mx-2 rounded-sm px-2 py-1 text-left text-[0.9375rem] leading-6 whitespace-pre-wrap wrap-anywhere hover:bg-neutral-100 focus-visible:outline-focus ${draft ? "text-content" : "text-neutral-700"}`}
									onClick={() => setEditing(true)}
								>
									<span id={fieldId}>
										{draft || "+ Add a project description"}
									</span>
								</button>
							) : (
								<p
									className={`whitespace-pre-wrap text-[0.9375rem] leading-6 wrap-anywhere ${description ? "text-content" : "text-neutral-700"}`}
								>
									{description || "No description yet."}
								</p>
							)}
						</>
					)}
				</section>
				<div className="space-y-5 border-t border-neutral-200 pt-5 empty:hidden">
					<OverviewSprints
						statuses={statuses}
						items={items}
						sprints={sprints}
						enabled={project.sprintsEnabled === true}
						workspaceId={workspaceId ?? null}
					/>
					<OverviewEpics statuses={statuses} epics={epics} items={items} />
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
				</div>
			</div>
			<ProjectDetails
				project={project}
				items={items}
				workspaceId={workspaceId ?? null}
			/>
		</div>
	);
}
