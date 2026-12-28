import type { ProjectActivityEvent } from "./projectActivityApi";

const actions = new Map(
	Object.entries({
		create: "created",
		tracker_item_created: "created",
		delete: "deleted",
		tracker_item_deleted: "deleted",
		move: "moved",
		comment_added: "commented on",
		attachment_added: "added an image to",
		attachment_removed: "removed an image from",
		tracker_dependency_added: "added a dependency to",
		tracker_dependency_removed: "removed a dependency from",
		tracker_sprint_created: "created sprint",
		tracker_sprint_updated: "updated sprint",
		tracker_sprint_started: "started sprint",
		tracker_sprint_ended: "ended sprint",
		tracker_sprint_deleted: "deleted sprint",
		tracker_epic_created: "created",
		tracker_epic_updated: "updated",
		tracker_epic_deleted: "deleted",
		tracker_phase_created: "created a phase",
		tracker_phase_updated: "updated a phase",
		tracker_phase_deleted: "deleted a phase",
		tracker_phase_completed: "completed a phase",
		tracker_phase_reopened: "reopened a phase",
		tracker_project_created: "created the project",
		tracker_project_updated: "updated the project",
		tracker_project_restored: "restored the project",
		tracker_project_archived: "archived the project",
		tracker_project_unarchived: "unarchived the project",
		tracker_milestone_created: "created a milestone",
		tracker_milestone_deleted: "deleted a milestone",
	}),
);
const labels = new Map(
	Object.entries({
		dueDate: "due date",
		startDate: "start date",
		sprint_position: "planning order",
		epic: "Epic",
	}),
);
const list = new Intl.ListFormat("en", { type: "conjunction" });

export function activityTarget(event: ProjectActivityEvent) {
	if (event.type.startsWith("tracker_epic_"))
		return event.cardTitle ? `epic ${event.cardTitle}` : "an epic";
	if (event.cardTitle) return event.cardTitle;
	if (event.sprintName) return event.sprintName;
	if (
		event.cardId !== null ||
		event.type.startsWith("tracker_item_") ||
		[
			"create",
			"update",
			"delete",
			"move",
			"comment_added",
			"attachment_added",
			"attachment_removed",
		].includes(event.type)
	)
		return "a task";
	return null;
}

export function projectActivityText(event: ProjectActivityEvent) {
	const { type, changed, fromColumn, toColumn } = event;
	if (type === "update" || type === "tracker_item_updated") {
		if (changed?.includes("restore")) return "restored";
		return changed?.length
			? `changed the ${list.format(changed.map((field) => labels.get(field) ?? field))} of`
			: "updated";
	}
	if (type === "move" && fromColumn && fromColumn === toColumn)
		return "reordered";
	if (
		type.startsWith("tracker_sprint_") &&
		!event.sprintName &&
		actions.has(type)
	)
		return actions.get(type)?.replace(" sprint", " a sprint");
	return (
		actions.get(type) ??
		(event.cardTitle || event.cardId !== null
			? "updated"
			: "updated the project")
	);
}
