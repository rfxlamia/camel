import { ChevronRight, PanelRightOpen, Plus } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { rollup } from "../../shared/trackerRollup";
import { Select } from "../../shared/ui";
import { ConvertButton } from "./convertContext";
import { EstimateNote } from "./EstimateNote";
import { canOfferDone, EPIC_STATES } from "./epicState";
import TrackerProgressBar from "./TrackerProgressBar";
import type {
	EpicState,
	TrackerEpic,
	TrackerPhase,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { TrashButton } from "./trashContext";

interface Props {
	epic: TrackerEpic;
	/** The Epic's Tasks, in list order. */
	items: WorkItem[];
	phases: TrackerPhase[];
	statuses: TrackerVocabulary[];
	/** The workspace's projects; the Epic can move to another one. */
	projects: TrackerProject[];
	showEstimates: boolean;
	open: boolean;
	onToggle: () => void;
	/** Opens the Epic's drawer; gets the button, to give focus back. */
	onOpenDetails: (opener: HTMLElement) => void;
	/** Starts a new task in this Epic. */
	onAddTask: () => void;
	/** Resolves when the change was saved or its failure was told. */
	onStateChange: (state: EpicState) => Promise<void>;
	/** The same for a move to another project (#478). */
	onProjectChange: (project: TrackerProject) => Promise<void>;
}

/** One Epic in the Planning view: state and progress, and its Tasks when open. */
export function TrackerEpicSection({
	epic,
	items,
	phases,
	statuses,
	projects,
	showEstimates,
	open,
	onToggle,
	onOpenDetails,
	onAddTask,
	onStateChange,
	onProjectChange,
}: Props) {
	const bodyId = useId();
	const [saving, setSaving] = useState(false);
	const progress = rollup(items);
	const phaseName = (id: number | null | undefined) =>
		phases.find((phase) => phase.id === id)?.name ?? "No phase";

	const move = async (projectId: number) => {
		const project = projects.find(({ id }) => id === projectId);
		if (saving || !project || projectId === epic.projectId) return;
		setSaving(true);
		await onProjectChange(project);
		setSaving(false);
	};

	const changeState = async (state: EpicState) => {
		if (saving || state === epic.state) return;
		setSaving(true);
		await onStateChange(state);
		setSaving(false);
	};

	return (
		<section
			aria-label={`${epic.key} ${epic.title}`}
			className="rounded-lg border border-line bg-surface shadow-sm"
		>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 md:px-4">
				<button
					type="button"
					aria-expanded={open}
					aria-controls={open ? bodyId : undefined}
					onClick={onToggle}
					className="flex min-w-48 flex-1 cursor-pointer items-center gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 any-pointer-coarse:min-h-11"
				>
					<ChevronRight
						size={14}
						aria-hidden
						className={`shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
					/>
					<span className="shrink-0 text-muted text-xs tabular-nums">
						{epic.key}
					</span>
					<span className="min-w-0 font-bold text-content text-sm wrap-anywhere">
						{epic.title}
					</span>
				</button>
				<div className="flex w-full items-center gap-4 sm:w-auto">
					<div className="min-w-0 flex-1 sm:w-32 sm:flex-none">
						<TrackerProgressBar rollup={progress} />
					</div>
					<Select
						variant="compact"
						aria-label={`State of ${epic.key}`}
						value={epic.state}
						aria-disabled={saving}
						onChange={(event) =>
							void changeState(event.target.value as EpicState)
						}
						className="w-36 shrink-0 any-pointer-coarse:[&_select]:min-h-11"
					>
						{EPIC_STATES.map(({ value, label }) => (
							<option
								key={value}
								value={value}
								disabled={value === "done" && !canOfferDone(epic, progress)}
							>
								{label}
							</option>
						))}
					</Select>
				</div>
			</div>

			{open && (
				<div id={bodyId} className="border-line border-t px-3 py-3 md:px-4">
					<div className="flex items-start justify-between gap-4">
						<p
							className={`min-w-0 max-w-prose whitespace-pre-wrap text-sm wrap-anywhere ${epic.description ? "text-content" : "text-muted"}`}
						>
							{epic.description || "No description yet."}
						</p>
						<div className="flex shrink-0 gap-2">
							<ConvertButton type="epic" item={epic} />
							<TrashButton type="epic" item={epic} />
							<button
								type="button"
								aria-label={`Open details of ${epic.key}`}
								onClick={(event) => onOpenDetails(event.currentTarget)}
								className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
							>
								<PanelRightOpen size={13} aria-hidden />
								Details
							</button>
						</div>
					</div>
					{projects.some(({ id }) => id !== epic.projectId) && (
						<div className="mt-3 flex items-center gap-2">
							<span aria-hidden className="text-muted text-xs">
								Project
							</span>
							<Select
								variant="compact"
								aria-label={`Project of ${epic.key}`}
								value={epic.projectId}
								aria-disabled={saving}
								onChange={(event) => void move(Number(event.target.value))}
								className="w-48 min-w-0 any-pointer-coarse:[&_select]:min-h-11"
							>
								{projects.map((project) => (
									<option key={project.id} value={project.id}>
										{project.name}
									</option>
								))}
							</Select>
						</div>
					)}
					{items.length > 0 ? (
						<ul className="mt-3 flex flex-col">
							{items.map((item) => (
								<li key={item.key}>
									<Link
										to={`/tracker/${item.key}`}
										className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-2 py-2 text-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11"
									>
										<span className="shrink-0 text-muted text-xs tabular-nums">
											{item.key}
										</span>
										<span className="min-w-32 flex-1 text-content wrap-anywhere">
											{item.title}
										</span>
										{showEstimates && <EstimateNote item={item} />}
										<span className="text-muted text-xs">
											{phaseName(item.phaseId)}
										</span>
										<span className="inline-flex w-28 items-center gap-1.5 text-muted text-xs">
											<StatusGlyph
												spec={statusGlyphSpec(statuses, item.status.id)}
											/>
											{item.status.name}
										</span>
									</Link>
								</li>
							))}
						</ul>
					) : (
						<p className="mt-3 text-muted text-sm">
							No tasks yet. Add one, or choose this Epic on an existing task.
						</p>
					)}
					{epic.state !== "done" && (
						<button
							type="button"
							aria-label={`Add task to ${epic.key}`}
							onClick={onAddTask}
							className={`${buttonGhostClass} mt-2 any-pointer-coarse:min-h-11`}
						>
							<Plus size={14} aria-hidden />
							Add task
						</button>
					)}
				</div>
			)}
		</section>
	);
}
