import type { TrackerPhase, TrackerProject } from "./trackerTypes";

/**
 * Installs a loaded list, except for projects this page already shows at a
 * higher version: the list was read before that change was saved.
 */
export function installProjects(
	current: TrackerProject[],
	loaded: TrackerProject[],
): TrackerProject[] {
	return loaded.map((project) => {
		const shown = current.find((candidate) => candidate.id === project.id);
		return shown && shown.version > project.version ? shown : project;
	});
}

/** Replaces one project in a list, unless a newer version is there already. */
export function replaceProject(
	projects: TrackerProject[],
	updated: TrackerProject,
): TrackerProject[] {
	return projects.map((candidate) =>
		candidate.id === updated.id && updated.version >= candidate.version
			? updated
			: candidate,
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
