import { Target } from "lucide-react";
import {
	type PickerOption,
	TrackerPropertyPicker,
} from "../../shared/TrackerPropertyPicker";
import { EPIC_STATES } from "./epicState";
import type { TrackerProject } from "./trackerTypes";
import { useProjectEpics } from "./useProjectEpics";

const NO_EPIC = "none";

interface Props {
	emptyText?: string;
	workspaceId: number | null;
	/** Epics belong to one project; without one there is nothing to choose. */
	project: TrackerProject | undefined;
	epicId: number | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onChange: (epicId: number | null) => void;
}

/** Chooses the Epic of a Task from the Epics of its project. */
export function TrackerEpicPicker({
	emptyText,
	workspaceId,
	project,
	epicId,
	open,
	onOpenChange,
	onChange,
}: Props) {
	const { epics, reload } = useProjectEpics(workspaceId, project);
	if (!project) return null;

	const selected = epics.find((epic) => epic.id === epicId);
	const options: PickerOption[] = [
		{ id: NO_EPIC, label: "No Epic", selected: epicId === null },
		...epics.map((epic) => ({
			id: String(epic.id),
			label: `${epic.key} ${epic.title}`,
			selected: epic.id === epicId,
			// The states that change what the Epic accepts, or whether it matters.
			hint:
				epic.state === "done" || epic.state === "canceled"
					? EPIC_STATES.find(({ value }) => value === epic.state)?.label
					: undefined,
		})),
	];

	return (
		<TrackerPropertyPicker
			placeholder="Epic"
			emptyText={emptyText}
			value={selected && `${selected.key} ${selected.title}`}
			triggerLabel={selected ? `Epic: ${selected.title}` : "Epic"}
			icon={<Target size={14} className="shrink-0 text-muted" aria-hidden />}
			searchPlaceholder="Set Epic to…"
			options={options}
			open={open}
			onOpenChange={(next) => {
				if (next) void reload();
				onOpenChange(next);
			}}
			onSelect={(id) => {
				const next = id === NO_EPIC ? null : Number(id);
				if (next !== epicId) onChange(next);
			}}
			numberKeys={false}
		/>
	);
}
