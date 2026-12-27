import { UserPlus } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { ApiError } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import { useShowToast } from "../../shared/ToastContext";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import { UserAvatar } from "../../shared/UserAvatar";
import {
	updateWorkItem,
	updateWorkItemStatus,
} from "../../shared/workItemMutations";
import { useAssignmentMarks, withMarks } from "../workload";
import {
	buildAssigneeOptions,
	buildTrackerRowStatusOptions,
} from "./trackerRowPickerOptions";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";
import type { usePlanningPeople } from "./usePlanningPeople";

export const PlanningFields = createContext<{
	workspaceId: number;
	members: ReturnType<typeof usePlanningPeople>["members"];
	onReload: () => Promise<unknown>;
} | null>(null);

export function usePlanningFields() {
	const fields = useContext(PlanningFields);
	if (!fields) throw new Error("Planning fields require a Planning panel");
	return fields;
}

export function PlanningField({
	item,
	statuses,
}: {
	item: WorkItem;
	statuses?: TrackerVocabulary[];
}) {
	const { workspaceId, members, onReload } = usePlanningFields();
	const toast = useShowToast();
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const marks = useAssignmentMarks(
		{ cardId: item.id, workspaceId },
		!statuses && open,
	);
	const names = item.assignees.map((person) => person.displayName).join(", ");
	const field = statuses ? "Status" : "Assignee";
	const current = statuses ? item.status.name : names || "Unassigned";
	const icon = statuses ? (
		<StatusGlyph size={16} spec={statusGlyphSpec(statuses, item.status.id)} />
	) : item.assignees.length ? (
		<span className="flex min-w-0 items-center gap-1 text-muted text-xs">
			<UserAvatar
				userId={item.assignees[0].id}
				name={item.assignees[0].displayName}
				size={20}
			/>
			<span className="truncate">
				{item.assignees.length === 1 ? names : `+${item.assignees.length - 1}`}
			</span>
		</span>
	) : (
		<UserPlus size={16} aria-hidden />
	);
	if (item.projectArchived) return <span title={current}>{icon}</span>;
	const save = async (id: number) => {
		if (saving || (statuses && item.status.id === id)) return;
		setSaving(true);
		try {
			if (statuses)
				await updateWorkItemStatus(workspaceId, item, id, item.version);
			else {
				const ids = item.assignees.map((p) => p.id);
				await updateWorkItem(workspaceId, item, {
					version: item.version,
					assigneeIds: ids.includes(id)
						? ids.filter((other) => other !== id)
						: [...ids, id],
				});
			}
		} catch (error) {
			toast(
				error instanceof ApiError && error.code === "version_conflict"
					? "This task changed. Check the latest values and try again."
					: (refusalMessage(error) ?? "Couldn't update this task."),
				"error",
			);
		} finally {
			try {
				await onReload();
			} finally {
				setSaving(false);
			}
		}
	};
	return (
		<div
			aria-busy={saving}
			className={`relative w-fit max-w-full text-muted [&>div>button]:size-8 [&>div>button]:cursor-pointer any-pointer-coarse:[&>div>button]:size-11 ${statuses ? "" : "[&>div>button]:w-auto [&>div>button]:min-w-8 [&>div>button]:max-w-full [&>div>button]:px-1"} ${saving ? "opacity-50" : ""}`}
		>
			<TrackerPropertyPicker
				variant="inline"
				placeholder={field}
				triggerLabel={`${field} ${item.key}: ${current}`}
				triggerTitle={current}
				icon={icon}
				searchPlaceholder={statuses ? "Search statuses" : "Search members"}
				align={statuses ? "left" : "right"}
				options={
					!open
						? []
						: statuses
							? buildTrackerRowStatusOptions(statuses, item.status.id)
							: withMarks(buildAssigneeOptions(members, item), marks)
				}
				open={open}
				onOpenChange={(next) => {
					if (!saving) setOpen(next);
				}}
				onSelect={(id) => void save(Number(id))}
			/>
		</div>
	);
}
