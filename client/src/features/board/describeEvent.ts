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
		case "github_repo_connected":
			return "connected a GitHub repository";
		case "github_repo_disconnected":
			return "disconnected the GitHub repository";
		default:
			return `changed ${card}`;
	}
}
