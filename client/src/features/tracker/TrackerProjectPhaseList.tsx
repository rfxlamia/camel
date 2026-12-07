import { Plus } from "lucide-react";
import TrackerPhaseEditor from "./TrackerPhaseEditor";
import TrackerPhaseSection from "./TrackerPhaseSection";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { TrackerProjectActions } from "./useTrackerProjectActions";

export const NO_PHASE_KEY = "no-phase";

interface TrackerProjectPhaseListProps {
	project: TrackerProject;
	projectItemCount: number;
	itemsByPhase: Map<number | null, WorkItem[]>;
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	collapsedKeys: Set<string>;
	onTogglePhase: (key: string) => void;
	onReorder: (
		phaseId: number | null,
		oldIndex: number,
		newIndex: number,
		itemKey: string,
	) => void;
	onStatusChange: (item: WorkItem, statusId: number) => void;
	onAddTask: (phaseId: number | null) => void;
	actions: TrackerProjectActions;
}

/** Phase sections, the "No phase" bucket, and phase create/edit editors. */
export default function TrackerProjectPhaseList({
	project,
	projectItemCount,
	itemsByPhase,
	statuses,
	priorities,
	collapsedKeys,
	onTogglePhase,
	onReorder,
	onStatusChange,
	onAddTask,
	actions,
}: TrackerProjectPhaseListProps) {
	const createEditor = (
		<TrackerPhaseEditor
			mode="create"
			onSubmit={actions.submitPhaseCreate}
			onCancel={actions.closePhaseEditor}
			submitting={actions.phaseEditorSubmitting}
			error={actions.phaseEditorError}
		/>
	);

	if (project.phases.length === 0 && projectItemCount === 0) {
		return (
			<div className="px-4 py-16 text-center md:px-6">
				{actions.phaseCreateOpen ? (
					<div className="mx-auto max-w-md text-left">{createEditor}</div>
				) : (
					<>
						<p className="text-neutral-600 text-sm">
							Nothing here yet — add your first phase.
						</p>
						<button
							type="button"
							aria-label="Create first phase"
							onClick={actions.openPhaseCreate}
							className="mt-4 inline-flex h-8 items-center gap-1.5 bg-ink px-3 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							<Plus size={15} aria-hidden />
							Create phase
						</button>
					</>
				)}
			</div>
		);
	}

	const noPhaseItems = itemsByPhase.get(null) ?? [];

	return (
		<div>
			{project.phases.map((phase) => {
				const phaseKey = String(phase.id);
				return (
					<TrackerPhaseSection
						key={phase.id}
						phase={phase}
						label={phase.name}
						items={itemsByPhase.get(phase.id) ?? []}
						statuses={statuses}
						priorities={priorities}
						collapsed={collapsedKeys.has(phaseKey)}
						onToggle={() => onTogglePhase(phaseKey)}
						onReorder={(oldIndex, newIndex, itemKey) =>
							onReorder(phase.id, oldIndex, newIndex, itemKey)
						}
						onRename={() => actions.startEditPhase(phase.id)}
						onDelete={() => actions.setDeletingPhaseId(phase.id)}
						onAddTask={() => onAddTask(phase.id)}
						onStatusChange={onStatusChange}
					>
						{actions.editingPhaseId === phase.id && (
							<TrackerPhaseEditor
								mode="edit"
								idPrefix={`phase-${phase.id}`}
								initialName={phase.name}
								initialSubtitle={phase.subtitle ?? ""}
								initialStartDate={phase.startDate ?? ""}
								initialEndDate={phase.endDate ?? ""}
								onSubmit={(values) =>
									void actions.submitPhaseUpdate(phase, values)
								}
								onCancel={actions.closePhaseEditor}
								submitting={actions.phaseEditorSubmitting}
								error={actions.phaseEditorError}
							/>
						)}
					</TrackerPhaseSection>
				);
			})}
			{noPhaseItems.length > 0 && (
				<TrackerPhaseSection
					phase={null}
					label="No phase"
					items={noPhaseItems}
					statuses={statuses}
					priorities={priorities}
					collapsed={collapsedKeys.has(NO_PHASE_KEY)}
					onToggle={() => onTogglePhase(NO_PHASE_KEY)}
					onReorder={(oldIndex, newIndex, itemKey) =>
						onReorder(null, oldIndex, newIndex, itemKey)
					}
					onAddTask={() => onAddTask(null)}
					onStatusChange={onStatusChange}
				/>
			)}
			{actions.phaseCreateOpen ? (
				createEditor
			) : (
				<div className="px-4 py-3 md:px-6">
					<button
						type="button"
						aria-label="Add phase"
						onClick={actions.openPhaseCreate}
						className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 text-neutral-700 text-sm transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<Plus size={15} aria-hidden />
						Add phase
					</button>
				</div>
			)}
		</div>
	);
}
