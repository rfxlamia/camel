import { useState } from "react";

/**
 * The Epic picked for a new Task. It counts only while the project it was
 * picked in is chosen, because an Epic belongs to one project.
 */
export function useEpicChoice(
	projectId: number | null,
	initial: { projectId?: number; epicId?: number | null },
) {
	const [choice, setChoice] = useState({
		projectId: initial.projectId ?? null,
		epicId: initial.epicId ?? null,
	});
	return {
		epicId: choice.projectId === projectId ? choice.epicId : null,
		setEpicId: (epicId: number | null) => setChoice({ projectId, epicId }),
	};
}
