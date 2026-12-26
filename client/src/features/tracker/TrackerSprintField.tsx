import { Flag } from "lucide-react";
import { useEffect, useState } from "react";
import { useShowToast } from "../../shared/ToastContext";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import { isCompleted } from "../../shared/trackerRollup";
import { isClosedTask } from "./sprintPlanning";
import { TrackerTakeOutDialog } from "./TrackerTakeOutDialog";
import type { TrackerProject, TrackerSprint, WorkItem } from "./trackerTypes";
import { useProjectSprints } from "./useProjectSprints";
import { TASK_CHANGED } from "./useTaskPlanning";

const NO_SPRINT = "none";
const nameOf = (sprint: TrackerSprint | null) => sprint?.name ?? "No sprint";

const icon = <Flag size={14} className="shrink-0 text-muted" aria-hidden />;

interface Props {
	workspaceId: number;
	/** The Task's project, which has sprint planning on. */
	project: TrackerProject;
	item: WorkItem;
}

/** The sprint a Subtask follows; nothing while its name is unknown. */
export function TrackerSubtaskSprint({ workspaceId, project, item }: Props) {
	const { sprints } = useProjectSprints(workspaceId, project);
	const sprint = sprints.find(({ id }) => id === item.sprintId) ?? null;
	if (!sprint && item.sprintId != null) return null;
	return (
		<p className="mt-1 flex items-center gap-1.5 text-content">
			{icon}
			{nameOf(sprint)}
		</p>
	);
}

/** Shows and changes a Task's sprint, under the rules of Planning (#409). */
export function TrackerSprintField({
	workspaceId,
	project,
	item,
	open,
	onOpenChange,
	onMove,
}: Props & {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** `seenCompleted`: whether the person saw the Task as completed. */
	onMove: (sprintId: number | null, seenCompleted: boolean) => void;
}) {
	const showToast = useShowToast();
	const { sprints, loaded, reload } = useProjectSprints(workspaceId, project);
	/** The sprint that a completed Task may leave, once the person agrees. */
	const [asking, setAsking] = useState<number | null>(null);

	const sprintId = item.sprintId ?? null;
	const current = sprints.find(({ id }) => id === sprintId);
	const leavesResult = current?.state === "running" && isCompleted(item);
	// Until its sprint is known, nobody can tell whether leaving it needs a question.
	const known = loaded && (sprintId === null || current !== undefined);
	const options = known
		? [null, ...sprints.filter(({ state }) => state !== "ended")].map(
				(sprint) => ({
					id: sprint ? String(sprint.id) : NO_SPRINT,
					label: nameOf(sprint),
					selected: (sprint?.id ?? null) === sprintId,
					hint: sprint?.state === "running" ? "Running" : undefined,
				}),
			)
		: [];

	const choose = (next: number | null) => {
		if (next === sprintId) return;
		if (next !== null && isClosedTask(item)) {
			showToast("Reopen this task before adding it to a sprint.", "error");
		} else if (next === null && leavesResult) setAsking(sprintId);
		else onMove(next, isCompleted(item));
	};

	// A live change can answer the question.
	const lostQuestion =
		asking !== null && !(leavesResult && sprintId === asking);
	useEffect(() => {
		if (!lostQuestion) return;
		setAsking(null);
		showToast(TASK_CHANGED, "error");
	}, [lostQuestion, showToast]);

	return (
		<>
			<TrackerPropertyPicker
				placeholder="Sprint"
				value={current?.name}
				triggerLabel={current ? `Sprint: ${current.name}` : "Sprint"}
				icon={icon}
				searchPlaceholder="Set sprint to…"
				options={options}
				open={open}
				onOpenChange={(next) => {
					if (next) void reload();
					onOpenChange(next);
				}}
				onSelect={(id) => choose(id === NO_SPRINT ? null : Number(id))}
				numberKeys={false}
			/>
			{asking !== null && !lostQuestion && current && (
				<TrackerTakeOutDialog
					taskKey={item.key}
					sprintName={current.name}
					onCancel={() => setAsking(null)}
					onConfirm={() => {
						setAsking(null);
						onMove(null, true);
					}}
				/>
			)}
		</>
	);
}
