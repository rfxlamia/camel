/** The sprint a new Task was opened in. */
export type SprintChoice = { id: number; name: string };

/**
 * The sprint counts only while the project it belongs to is chosen; `note`
 * tells the person whether the new Task will be in it.
 */
export function sprintChoice(
	projectId: number | null,
	initial: { projectId?: number; sprint?: SprintChoice },
) {
	const { sprint } = initial;
	if (!sprint) return { sprintId: null, sprintNote: null };
	return projectId === initial.projectId
		? { sprintId: sprint.id, sprintNote: `Starts in ${sprint.name}.` }
		: {
				sprintId: null,
				sprintNote: `Without its project, this task won't be in ${sprint.name}.`,
			};
}
