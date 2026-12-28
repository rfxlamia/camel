import { expect, it } from "vitest";
import { projectActivityDetails } from "./project-activity-details.js";

it("only includes the sprint name for sprint events", () => {
	const payload = { name: "Launch", projectId: 1 };
	expect(projectActivityDetails("tracker_sprint_started", payload)).toEqual({
		sprintName: "Launch",
	});
	expect(projectActivityDetails("tracker_project_updated", payload)).toEqual(
		{},
	);
});
it.each([
	"update",
	"tracker_item_updated",
])("limits %s to known field names", (type) => {
	expect(
		projectActivityDetails(type, {
			changed: ["status", null, "private", "assignees"],
			from: "old",
			to: "new",
			name: "other",
		}),
	).toEqual({ changed: ["status", "assignees"] });
});
it("omits absent or malformed details", () => {
	for (const payload of [
		null,
		{},
		{ changed: "status" },
		{ changed: ["unknown"] },
	])
		expect(projectActivityDetails("update", payload)).toEqual({});
});
