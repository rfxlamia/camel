import { Layers, ListTodo, Plus } from "lucide-react";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import { ListEditorContext, type ListEditors } from "./ListRow";
import { GroupedList } from "./TrackerItemsList";
import { TrackerPhaseCompleteDialog } from "./TrackerPhaseCompleteDialog";
import {
	openTaskCount,
	TrackerPhaseCompletion,
} from "./TrackerPhaseCompletion";
import TrackerPhaseEditor from "./TrackerPhaseEditor";
import TrackerPhaseSection from "./TrackerPhaseSection";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import type { TrackerProjectActions } from "./useTrackerProjectActions";

export const NO_PHASE_KEY = "no-phase";

interface TrackerProjectPhaseListProps {
	editors: ListEditors;
	project: TrackerProject;
	/** All tasks of the project; `shownItemCount` is what a filter leaves. */
	projectItemCount: number;
	shownItemCount: number;
	itemsByPhase: Map<number | null, WorkItem[]>;
	allItemsByPhase: Map<number | null, WorkItem[]>;

	collapsedKeys: Set<string>;
	onTogglePhase: (key: string) => void;
	onReorder?: (
		phaseId: number | null,
		oldIndex: number,
		newIndex: number,
		itemKey: string,
	) => void;

	onAddTask?: (phaseId: number | null) => void;
	actions: TrackerProjectActions;
}

/** Phase sections, the "No phase" bucket, and phase create/edit editors. */
export default function TrackerProjectPhaseList({
	editors,
	project,
	projectItemCount,
	shownItemCount,
	itemsByPhase,
	allItemsByPhase,

	collapsedKeys,
	onTogglePhase,
	onReorder,

	onAddTask,
	actions,
}: TrackerProjectPhaseListProps) {
	const canManage = project.canManage ?? false;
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
			<div className="flex grow flex-col justify-center px-4 py-16 text-center md:px-6">
				{actions.phaseCreateOpen ? (
					<div className="mx-auto w-full max-w-md text-left">
						{createEditor}
					</div>
				) : (
					<EmptyState
						icon={ListTodo}
						title="Clean slate"
						description={
							canManage
								? "Add your first task and get rolling, or plan the work in phases first."
								: "Add your first task and get rolling."
						}
						action={
							<div className="flex flex-wrap justify-center gap-2">
								<button
									type="button"
									onClick={() => onAddTask?.(null)}
									className={`${buttonPrimaryClass} h-9`}
								>
									<Plus size={15} aria-hidden />
									New task
								</button>
								{canManage && (
									<button
										type="button"
										data-tour="add-phase"
										onClick={actions.openPhaseCreate}
										className={`${buttonSecondaryClass} h-9`}
									>
										<Layers size={15} aria-hidden />
										Add phase
									</button>
								)}
							</div>
						}
					/>
				)}
			</div>
		);
	}

	const completing = project.phases.find(
		(phase) => phase.id === actions.completingPhaseId,
	);
	const groups = [...project.phases, null].map((phase) => ({
		phase,
		key: phase ? String(phase.id) : NO_PHASE_KEY,
		label: phase?.name ?? "No phase",
		items: itemsByPhase.get(phase?.id ?? null) ?? [],
		allItems: allItemsByPhase.get(phase?.id ?? null) ?? [],
	}));
	return (
		<div>
			<ListEditorContext.Provider value={editors}>
				<GroupedList
					key={project.id}
					visibleGroups={groups}
					itemCount={shownItemCount}
					groupLabel="phase"
					icon={() => <Layers size={14} />}
					renderGroup={({ phase, key: phaseKey, items, allItems, label }) => {
						return (
							<TrackerPhaseSection
								key={phaseKey}
								phase={phase}
								label={label}
								items={items}
								allItems={allItems}
								collapsed={collapsedKeys.has(phaseKey)}
								onToggle={() => onTogglePhase(phaseKey)}
								onReorder={
									onReorder &&
									((oldIndex, newIndex, itemKey) =>
										onReorder(phase?.id ?? null, oldIndex, newIndex, itemKey))
								}
								onRename={
									phase && canManage
										? () => actions.startEditPhase(phase.id)
										: undefined
								}
								onDelete={
									phase && canManage
										? () => actions.setDeletingPhaseId(phase.id)
										: undefined
								}
								onComplete={
									phase && canManage && phase.completedOn == null
										? () => actions.setCompletingPhaseId(phase.id)
										: undefined
								}
								onAddTask={onAddTask && (() => onAddTask(phase?.id ?? null))}
							>
								{phase && actions.editingPhaseId !== phase.id && (
									<TrackerPhaseCompletion
										phase={phase}
										allItems={allItems}
										canManage={canManage}
										onComplete={() => actions.setCompletingPhaseId(phase.id)}
										onReopen={async () => {
											await actions.reopenPhase(phase);
											document
												.querySelector<HTMLElement>(
													`[data-testid="toggle-phase-${phase.id}"]`,
												)
												?.focus();
										}}
									/>
								)}
								{phase && actions.editingPhaseId === phase.id && (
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
					}}
				/>
			</ListEditorContext.Provider>
			{completing && (
				<TrackerPhaseCompleteDialog
					phase={completing}
					openTasks={openTaskCount(allItemsByPhase.get(completing.id) ?? [])}
					onConfirm={(reason) => actions.completePhase(completing, reason)}
					onClose={() => actions.setCompletingPhaseId(null)}
				/>
			)}
			{actions.phaseCreateOpen && createEditor}
			{!actions.phaseCreateOpen && canManage && (
				<div className="px-4 py-3 md:px-6">
					<button
						type="button"
						aria-label="Add phase"
						data-tour="add-phase"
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
