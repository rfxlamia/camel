import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import type { TrackerDependency } from "./trackerTypes";

/** The server's own reason for a refusal; anything else gets general advice. */
function changeError(err: unknown): Error {
	const refused =
		err instanceof ApiError && err.status >= 400 && err.status < 500;
	return new Error(
		refused
			? err.message
			: "Couldn't save the link. Check your connection and try again.",
		{ cause: err },
	);
}

/**
 * A project's finish-to-start links. Reloads when `reloadKey` changes and
 * after every change, also a refused one, since a refusal often means the
 * links moved on. Only the newest load's answer is kept. Mount it under a
 * `key` of the project id where the project can change.
 */
export function useProjectDependencies(
	workspaceId: number,
	projectId: number,
	reloadKey: unknown,
) {
	const [links, setLinks] = useState<TrackerDependency[]>([]);
	const [loaded, setLoaded] = useState(false);
	const [error, setError] = useState(false);
	const seq = useRef(0);

	const load = useCallback(async () => {
		const mine = ++seq.current;
		try {
			const res = await api.listTrackerDependencies(workspaceId, projectId);
			if (mine !== seq.current) return;
			setLinks(res.dependencies);
			setLoaded(true);
			setError(false);
		} catch {
			if (mine === seq.current) setError(true);
		}
	}, [workspaceId, projectId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only signals a reload.
	useEffect(() => {
		void load();
		return () => {
			seq.current++;
		};
	}, [load, reloadKey]);

	/** Runs a change; throws an Error with a message to show when it fails. */
	const change = useCallback(
		async (send: () => Promise<unknown>) => {
			try {
				await send();
			} catch (err) {
				throw changeError(err);
			} finally {
				await load();
			}
		},
		[load],
	);

	const add = useCallback(
		(link: TrackerDependency) =>
			change(() => api.createTrackerDependency(workspaceId, projectId, link)),
		[change, workspaceId, projectId],
	);
	const remove = useCallback(
		(link: TrackerDependency) =>
			change(() => api.deleteTrackerDependency(workspaceId, projectId, link)),
		[change, workspaceId, projectId],
	);

	return { links, loaded, error, add, remove };
}
