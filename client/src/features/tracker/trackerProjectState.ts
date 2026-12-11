import type { TrackerPhase, TrackerProject } from "./trackerTypes";

/** Replaces one project in a list. */
export function replaceProject(
	projects: TrackerProject[],
	updated: TrackerProject,
): TrackerProject[] {
	return projects.map((candidate) =>
		candidate.id === updated.id ? updated : candidate,
	);
}

/** Replaces one phase inside its project. */
export function replacePhase(
	projects: TrackerProject[],
	updated: TrackerPhase,
): TrackerProject[] {
	return projects.map((candidate) => {
		if (candidate.id !== updated.projectId) return candidate;
		return {
			...candidate,
			phases: candidate.phases.map((phase) =>
				phase.id === updated.id ? updated : phase,
			),
		};
	});
}

/** Adds a phase to its project, keeping phases in position order. */
export function appendPhase(
	projects: TrackerProject[],
	created: TrackerPhase,
): TrackerProject[] {
	return projects.map((candidate) => {
		if (candidate.id !== created.projectId) return candidate;
		const phases = [...candidate.phases, created].sort(
			(a, b) => a.position - b.position,
		);
		return { ...candidate, phases };
	});
}
