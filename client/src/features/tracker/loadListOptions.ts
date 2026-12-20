import { api } from "../../api";
import type { TrackerVocabulary, WorkspaceMember } from "../../types";
export async function loadListOptions(wsId: number) {
	const [labelResult, memberResult] = await Promise.all([
		api
			.listTrackerVocabularies(wsId, "label")
			.then((data) => ({ data, state: "ready" as const }))
			.catch(() => ({
				data: [] as TrackerVocabulary[],
				state: "failed" as const,
			})),
		api
			.getWorkspaceMembers(wsId)
			.then((result) => ({ data: result.members, state: "ready" as const }))
			.catch(() => ({
				data: [] as WorkspaceMember[],
				state: "failed" as const,
			})),
	]);
	return { labelResult, memberResult };
}
