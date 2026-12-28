const fields = new Set([
	"title",
	"description",
	"assignees",
	"dueDate",
	"startDate",
	"priority",
	"labels",
	"project",
	"phase",
	"epic",
	"schedule",
	"status",
	"estimate",
	"sprint",
	"sprint_position",
	"position",
	"type",
	"restore",
]);
const sprintEvents = new Set([
	"tracker_sprint_created",
	"tracker_sprint_updated",
	"tracker_sprint_started",
	"tracker_sprint_ended",
	"tracker_sprint_deleted",
]);

/** The project feed needs field names, never their previous or new values. */
export function projectActivityDetails(type: string, payload: unknown) {
	if (!payload || typeof payload !== "object") return {};
	if (
		sprintEvents.has(type) &&
		"name" in payload &&
		typeof payload.name === "string" &&
		payload.name.trim()
	)
		return { sprintName: payload.name };
	if (type !== "tracker_item_updated" && type !== "update") return {};
	if (!("changed" in payload) || !Array.isArray(payload.changed)) return {};
	const changed = payload.changed.filter(
		(field): field is string => typeof field === "string" && fields.has(field),
	);
	return changed.length ? { changed } : {};
}
