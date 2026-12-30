// Shared tracker fixtures for TrackerProjectPage, TrackerRow and
// TrackerCreateModal tests. Lives in shared/ so page tests can import it
// without a deep import into features/tracker (FM-RULE-4).
import type {
	TrackerEpic,
	TrackerPhase,
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "../types";

const FIXTURE_TIMESTAMP = "2026-08-01T00:00:00Z";

export function makePhase(
	overrides: Partial<TrackerPhase> & { id: number },
): TrackerPhase {
	return {
		projectId: 1,
		name: "Phase",
		subtitle: "",
		startDate: null,
		endDate: null,
		position: 1024,
		version: 1,
		createdAt: FIXTURE_TIMESTAMP,
		updatedAt: FIXTURE_TIMESTAMP,
		...overrides,
	};
}

/** A project as an Owner or Admin sees it, so every control shows. */
export function makeProject(
	overrides: Partial<TrackerProject> & { id: number },
): TrackerProject {
	return {
		name: "Project",
		startDate: null,
		endDate: null,
		position: 1024,
		version: 1,
		canManage: true,
		canAppoint: true,
		phases: [],
		createdAt: FIXTURE_TIMESTAMP,
		updatedAt: FIXTURE_TIMESTAMP,
		...overrides,
	};
}

export function makeEpic(
	overrides: Partial<TrackerEpic> & { id: number },
): TrackerEpic {
	return {
		key: `CA-${overrides.id}`,
		projectId: 1,
		title: "Epic",
		description: "",
		state: "planned",
		startDate: null,
		targetDate: null,
		completedOn: null,
		completionReason: null,
		position: overrides.id * 1024,
		version: 1,
		createdAt: FIXTURE_TIMESTAMP,
		updatedAt: FIXTURE_TIMESTAMP,
		...overrides,
	};
}

export function makeSprint(
	overrides: Partial<TrackerSprint> & { id: number },
): TrackerSprint {
	const number = overrides.number ?? 1;
	return {
		projectId: 1,
		number,
		name: `Sprint ${number}`,
		goal: "",
		startDate: null,
		endDate: null,
		startedAt: null,
		endedAt: null,
		timeZone: null,
		state: "planned",
		overdue: false,
		version: 1,
		...overrides,
	};
}

export const persiapan = makePhase({ id: 9, name: "Persiapan" });

export const releaseProject = makeProject({
	id: 1,
	name: "Rilis v2",
	phases: [persiapan],
});

export const featureLabel: TrackerVocabulary = {
	id: 3,
	kind: "label",
	name: "Feature",
	position: 1000,
	colour: "oklch(0.7 0.1 260)",
};

export const backlogStatus: TrackerVocabulary = {
	id: 1,
	kind: "status",
	name: "Backlog",
	position: 1024,
	colour: "oklch(0.7 0.1 200)",
	category: "backlog",
};

export function makeWorkItem(
	overrides: Partial<WorkItem> & { id: number; status: WorkItem["status"] },
): WorkItem {
	return {
		key: "CA-1",
		title: "Workspace Rename",
		description: "",
		source: "tracker",
		priority: null,
		labels: [featureLabel],
		assignees: [{ id: 7, displayName: "Alice", username: "alice" }],
		version: 1,
		createdAt: "2026-07-04T00:00:00Z",
		updatedAt: "2026-07-04T00:00:00Z",
		...overrides,
	};
}
