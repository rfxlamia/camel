import { Folder, Signpost } from "lucide-react";
import { useState } from "react";
import {
	type PickerOption,
	TrackerPropertyPicker,
} from "../../shared/TrackerPropertyPicker";
import { isTaskOverdue } from "../../shared/trackerRollup";
import type { WorkspaceMember } from "../../types";
import TrackerDateFields from "./TrackerDateFields";
import { TrackerEpicPicker } from "./TrackerEpicPicker";
import TrackerProperties from "./TrackerProperties";
import { TrackerSprintField, TrackerSubtaskSprint } from "./TrackerSprintField";
import type { ItemPropertyPatch } from "./trackerDetailPatch";
import { itemPercent } from "./trackerTimelineModel";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";

interface TrackerDetailRailProps {
	workspaceId: number;
	item: WorkItem;
	startDate: string;
	endDate: string;
	onStartDateChange: (value: string) => void;
	onEndDateChange: (value: string) => void;
	projects: TrackerProject[];
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	labels: TrackerVocabulary[];
	members: WorkspaceMember[];
	onChange: (patch: ItemPropertyPatch) => void;
	/** `seenCompleted`: whether the person saw the Task as completed. */
	onMoveToSprint: (sprintId: number | null, seenCompleted: boolean) => void;
}

/** Schedule, project/phase pickers, and the property list beside the item. */
export default function TrackerDetailRail({
	workspaceId,
	item,
	startDate,
	endDate,
	onStartDateChange,
	onEndDateChange,
	projects,
	statuses,
	priorities,
	labels,
	members,
	onChange,
	onMoveToSprint,
}: TrackerDetailRailProps) {
	const [openRailPicker, setOpenRailPicker] = useState<
		"project" | "phase" | "epic" | "sprint" | null
	>(null);
	const selectedProject = projects.find((p) => p.id === item.projectId);
	const selectedPhase = selectedProject?.phases.find(
		(p) => p.id === item.phaseId,
	);
	const sprintProject = selectedProject?.sprintsEnabled
		? selectedProject
		: undefined;
	const projectOptions: PickerOption[] = projects.map((p) => ({
		id: String(p.id),
		label: p.name,
		selected: p.id === item.projectId,
	}));
	const phaseOptions: PickerOption[] = (selectedProject?.phases ?? []).map(
		(ph) => ({
			id: String(ph.id),
			label: ph.name,
			selected: ph.id === item.phaseId,
		}),
	);

	return (
		// Everything here is a change, so an archived project (#564) disables it.
		<fieldset
			disabled={item.projectArchived}
			className="order-first min-w-0 shrink-0 border-neutral-200 lg:order-none lg:w-[264px] lg:shrink-0 lg:border-l [&>aside]:lg:border-l-0 [&>aside]:lg:w-full"
		>
			<div className="border-neutral-200 border-b px-4 py-4 md:px-6 lg:border-b-0 lg:px-5 lg:pt-6 lg:pb-4">
				<h2 className="font-medium text-xs text-neutral-500 uppercase tracking-[0.08em]">
					Schedule
				</h2>
				<div className="mt-3">
					<TrackerDateFields
						idPrefix="tracker-detail"
						layout="rail"
						startDate={startDate}
						endDate={endDate}
						endLabel={item.source === "board" ? "Due date" : undefined}
						onStartDateChange={onStartDateChange}
						onEndDateChange={onEndDateChange}
					/>
					<dl className="mt-3 flex items-baseline justify-between gap-3 text-sm">
						<dt className="text-neutral-600">Progress</dt>
						<dd className="font-medium text-neutral-900 tabular-nums">
							{itemPercent(item)}%
						</dd>
					</dl>
					{item.source !== "board" && isTaskOverdue(item) && (
						<p
							aria-label="Overdue"
							className="mt-2 font-medium text-error-900 text-xs"
						>
							Overdue
						</p>
					)}
				</div>
				{item.parent && (
					<div className="mt-4 text-sm">
						{selectedProject && (
							<p className="flex items-center gap-1.5 text-content">
								<Folder
									size={14}
									className="shrink-0 text-neutral-500"
									aria-hidden
								/>
								{selectedProject.name}
							</p>
						)}
						{sprintProject && (
							<TrackerSubtaskSprint
								workspaceId={workspaceId}
								project={sprintProject}
								item={item}
							/>
						)}
						<p className="mt-1 text-muted">
							{sprintProject
								? "Project, phase, Epic and sprint follow the parent task."
								: "Project, phase and Epic follow the parent task."}
						</p>
					</div>
				)}
				{!item.parent && projects.length > 0 && (
					<div className="mt-4 flex flex-col gap-1.5">
						<TrackerPropertyPicker
							placeholder="Project"
							value={selectedProject?.name}
							icon={
								<Folder
									size={14}
									className="shrink-0 text-neutral-500"
									aria-hidden
								/>
							}
							searchPlaceholder="Set project to…"
							options={projectOptions}
							open={openRailPicker === "project"}
							onOpenChange={(open) =>
								setOpenRailPicker(open ? "project" : null)
							}
							onSelect={(id) =>
								onChange({ projectId: Number(id), phaseId: null })
							}
						/>
						<TrackerPropertyPicker
							placeholder="Phase"
							value={selectedPhase?.name}
							icon={
								<Signpost
									size={14}
									className="shrink-0 text-neutral-500"
									aria-hidden
								/>
							}
							searchPlaceholder="Set phase to…"
							options={phaseOptions}
							open={openRailPicker === "phase"}
							onOpenChange={(open) => setOpenRailPicker(open ? "phase" : null)}
							onSelect={(id) => {
								if (item.projectId == null) return;
								onChange({ projectId: item.projectId, phaseId: Number(id) });
							}}
						/>
						<TrackerEpicPicker
							workspaceId={workspaceId}
							project={selectedProject}
							epicId={item.epicId ?? null}
							open={openRailPicker === "epic"}
							onOpenChange={(open) => setOpenRailPicker(open ? "epic" : null)}
							onChange={(epicId) => onChange({ epicId })}
						/>
						{sprintProject && (
							<TrackerSprintField
								workspaceId={workspaceId}
								project={sprintProject}
								item={item}
								open={openRailPicker === "sprint"}
								onOpenChange={(open) =>
									setOpenRailPicker(open ? "sprint" : null)
								}
								onMove={onMoveToSprint}
							/>
						)}
					</div>
				)}
			</div>
			<TrackerProperties
				item={item}
				statuses={statuses}
				priorities={priorities}
				labels={labels}
				members={members}
				onChange={onChange}
			/>
		</fieldset>
	);
}
