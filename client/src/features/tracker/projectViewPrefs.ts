/** The project page's views, as the view switch and the settings name them. */
export const PROJECT_VIEW_OPTIONS = [
	{ value: "planning", label: "Planning" },
	{ value: "board", label: "Board" },
	{ value: "timeline", label: "Timeline" },
	{ value: "overview", label: "Overview" },
	{ value: "reports", label: "Reports" },
] as const;

export type ProjectView =
	| (typeof PROJECT_VIEW_OPTIONS)[number]["value"]
	| "list";

export const PROJECT_VIEW_STORAGE_KEY = "projectViewByUserProject";

/** A known view, or null so that the next choice applies. */
export function parseProjectView(value: unknown): ProjectView | null {
	// Older links and preferences open the list layout inside Planning.
	if (value === "list") return value;
	return (
		PROJECT_VIEW_OPTIONS.find((view) => view.value === value)?.value ?? null
	);
}

/** Whose memory it is: one person, in one project of one workspace. */
export interface ProjectViewKey {
	userId: number;
	workspaceId: number;
	projectId: number;
}

const entry = ({ userId, workspaceId, projectId }: ProjectViewKey) =>
	`${userId}:${workspaceId}:${projectId}`;

function readMap(): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(
			localStorage.getItem(PROJECT_VIEW_STORAGE_KEY) ?? "{}",
		);
		return typeof parsed === "object" && parsed !== null
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

export function readProjectView(key: ProjectViewKey): ProjectView | null {
	return parseProjectView(readMap()[entry(key)]);
}

export function writeProjectView(key: ProjectViewKey, view: ProjectView): void {
	try {
		localStorage.setItem(
			PROJECT_VIEW_STORAGE_KEY,
			JSON.stringify({ ...readMap(), [entry(key)]: view }),
		);
	} catch {
		// Storage unavailable: the view is simply not remembered.
	}
}
