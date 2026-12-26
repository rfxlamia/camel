import { api } from "../../api";

/** What a project's page shows; `archived` is the project while it is (#564). */
export async function loadProjectPage(
	workspaceId: number,
	projectId: number | null,
) {
	const [projects, items, statuses, priorities] = await Promise.all([
		api.listTrackerProjects(workspaceId),
		api.listWorkItems(workspaceId),
		api.listTrackerVocabularies(workspaceId, "status"),
		api.listTrackerVocabularies(workspaceId, "priority"),
	]);
	const own = ({ id }: { id: number }) => id === projectId;
	// Asked for only then, so that the page does not say "not found" first.
	const archived =
		projectId === null || projects.some(own)
			? undefined
			: (await api.listArchivedProjects(workspaceId)).find(own);
	return { projects, archived, items, statuses, priorities };
}
