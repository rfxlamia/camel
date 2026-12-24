import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { useBoard } from "./BoardContext";
import type { BoardFilterOption } from "./useBoardFilterOptions";

export interface WorkspaceSprints {
	/** Running and planned sprints, named with their project. */
	options: BoardFilterOption[];
	/** False until a load succeeds: then a missing sprint is really gone. */
	loaded: boolean;
}

const NOT_LOADED: WorkspaceSprints = { options: [], loaded: false };

/**
 * The sprints workspace Tasks can be filtered by (#409). They load again after
 * every project event, which each sprint change sends, and after a reconnect;
 * a failed load keeps the last answer. `null` loads nothing.
 */
export function useWorkspaceSprints(
	workspaceId: number | null,
	{
		subscribeTrackerEvents,
		connectionRevision,
	}: Pick<
		ReturnType<typeof useBoard>,
		"subscribeTrackerEvents" | "connectionRevision"
	>,
): WorkspaceSprints {
	const [answer, setAnswer] = useState<
		(WorkspaceSprints & { workspaceId: number }) | null
	>(null);
	const requested = useRef(0);
	const applied = useRef(0);

	const load = useCallback(async () => {
		if (workspaceId === null) return;
		const request = ++requested.current;
		try {
			const { sprints } = await api.listWorkspaceSprints(workspaceId);
			// Only a newer answer counts: a newer request may still fail.
			if (request < applied.current) return;
			applied.current = request;
			setAnswer({
				workspaceId,
				loaded: true,
				options: sprints.map(({ id, name, projectName }) => ({
					id,
					name: `${name} · ${projectName}`,
				})),
			});
		} catch {
			// The filter is only an offer; the next event or reconnect tries again.
		}
	}, [workspaceId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: events sent while the stream was down are lost, so a new connection loads again.
	useEffect(() => {
		void load();
	}, [load, connectionRevision]);

	useEffect(
		() =>
			subscribeTrackerEvents(({ type }) => {
				if (type.startsWith("tracker.project.")) void load();
			}),
		[subscribeTrackerEvents, load],
	);

	return answer && answer.workspaceId === workspaceId ? answer : NOT_LOADED;
}
