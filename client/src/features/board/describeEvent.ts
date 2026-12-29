import type { ActivityEvent } from "../activity";

/** One-line, human description of an activity event ("moved “X” from A to B"). */
export function describeEvent(e: ActivityEvent): string {
	const card = e.cardTitle ? `“${e.cardTitle}”` : "a card";
	switch (e.type) {
		case "create":
			return `added ${card}${e.toColumn ? ` to ${e.toColumn}` : ""}`;
		case "move":
			return `moved ${card}${e.fromColumn ? ` from ${e.fromColumn}` : ""}${
				e.toColumn ? ` to ${e.toColumn}` : ""
			}`;
		case "update":
			return `updated ${card}`;
		case "delete":
			return `deleted ${card}`;
		case "attachment_added":
			return `added an image to ${card}`;
		case "attachment_removed":
			return `removed an image from ${card}`;
		case "comment_added":
			return `commented on ${card}`;
		case "reorder":
			return `reordered ${card}${e.toColumn ? ` in ${e.toColumn}` : ""}`;
		case "checklist_item_added":
			return `added a checklist item to ${card}`;
		case "checklist_item_renamed":
			return `renamed a checklist item on ${card}`;
		case "checklist_item_checked":
			return `checked off a checklist item on ${card}`;
		case "checklist_item_unchecked":
			return `unchecked a checklist item on ${card}`;
		case "checklist_item_removed":
			return `removed a checklist item from ${card}`;
		case "linear_ticket_created":
			return `created a Linear ticket${e.cardTitle ? ` from ${card}` : ""}`;
		case "github_repo_connected":
			return "connected a GitHub repository";
		case "github_repo_disconnected":
			return "disconnected the GitHub repository";
		default:
			return `changed ${card}`;
	}
}
