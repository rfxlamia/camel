import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { api } from "../api";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkspaceMember,
} from "../types";

export type TaskMetadataCatalogKey =
	| "assignee"
	| "priority"
	| "label"
	| "status"
	| "project";

type CatalogItems = {
	assignee: WorkspaceMember[];
	priority: TrackerVocabulary[];
	label: TrackerVocabulary[];
	status: TrackerVocabulary[];
	project: TrackerProject[];
};

export type TaskMetadataCatalogEntry<K extends TaskMetadataCatalogKey> =
	| { status: "loading" }
	| { status: "ready"; items: CatalogItems[K] }
	| { status: "empty" }
	| { status: "failed"; error: string };

export interface TaskMetadataCatalogs {
	/** The workspace the entries belong to; absent in a hand-made test value. */
	workspaceId?: number | null;
	assignee: TaskMetadataCatalogEntry<"assignee">;
	priority: TaskMetadataCatalogEntry<"priority">;
	label: TaskMetadataCatalogEntry<"label">;
	status: TaskMetadataCatalogEntry<"status">;
	project: TaskMetadataCatalogEntry<"project">;
	/**
	 * Refetch a catalog. `silent` keeps the current entry on screen while the
	 * request runs, and keeps it if the request fails (used after a create).
	 */
	retry: (key: TaskMetadataCatalogKey, options?: { silent?: boolean }) => void;
}

const loadingCatalogs = (): Omit<TaskMetadataCatalogs, "retry"> => ({
	assignee: { status: "loading" },
	priority: { status: "loading" },
	label: { status: "loading" },
	status: { status: "loading" },
	project: { status: "loading" },
});

const TaskMetadataCatalogContext = createContext<TaskMetadataCatalogs | null>(
	null,
);

const LOADERS: {
	[K in TaskMetadataCatalogKey]: (
		workspaceId: number,
	) => Promise<CatalogItems[K]>;
} = {
	assignee: (workspaceId) =>
		api.getWorkspaceMembers(workspaceId).then((result) => result.members),
	priority: (workspaceId) =>
		api.listTrackerVocabularies(workspaceId, "priority"),
	label: (workspaceId) => api.listTrackerVocabularies(workspaceId, "label"),
	status: (workspaceId) => api.listTrackerVocabularies(workspaceId, "status"),
	project: (workspaceId) => api.listTrackerProjects(workspaceId),
};

function conciseCatalogError(
	key: TaskMetadataCatalogKey,
	error: unknown,
): string {
	const fallback = {
		assignee: "Couldn't load assignees.",
		priority: "Couldn't load priorities.",
		label: "Couldn't load labels.",
		status: "Couldn't load statuses.",
		project: "Couldn't load projects.",
	}[key];
	if (error instanceof Error && error.message.trim()) {
		return error.message;
	}
	return fallback;
}

function toCatalogEntry<K extends TaskMetadataCatalogKey>(
	_key: K,
	items: CatalogItems[K],
): TaskMetadataCatalogEntry<K> {
	if (items.length === 0) {
		return { status: "empty" };
	}
	return { status: "ready", items };
}

export function TaskMetadataCatalogProvider({
	workspaceId,
	children,
}: {
	workspaceId: number | null;
	children: ReactNode;
}) {
	// The entries belong to one workspace; another one reads as loading, even in
	// the render before the effect below resets them.
	const [state, setState] = useState(() => ({
		workspaceId,
		entries: loadingCatalogs(),
	}));
	// Requests are numbered so an older response never replaces a newer one, and
	// none from before the last workspace change is shown.
	const requestRef = useRef(0);
	const appliedRef = useRef<Partial<Record<TaskMetadataCatalogKey, number>>>(
		{},
	);
	const floorRef = useRef(0);
	const currentWorkspaceRef = useRef(workspaceId);

	const loadCatalog = useCallback(
		async (
			key: TaskMetadataCatalogKey,
			activeWorkspaceId: number,
			silent = false,
		) => {
			const request = ++requestRef.current;
			const update = (
				next: (
					current: TaskMetadataCatalogEntry<TaskMetadataCatalogKey>,
				) => TaskMetadataCatalogEntry<TaskMetadataCatalogKey>,
			) =>
				setState((prev) =>
					prev.workspaceId === activeWorkspaceId
						? {
								...prev,
								entries: { ...prev.entries, [key]: next(prev.entries[key]) },
							}
						: prev,
				);
			if (!silent) update(() => ({ status: "loading" }));

			const entry = await LOADERS[key](activeWorkspaceId)
				.then((items) => toCatalogEntry(key, items))
				.catch((error) => ({
					status: "failed" as const,
					error: conciseCatalogError(key, error),
				}));
			const newest = Math.max(floorRef.current, appliedRef.current[key] ?? 0);
			if (request <= newest) return;
			if (silent && entry.status === "failed") {
				// Not counted as applied: an older request may still succeed.
				update((current) => (current.status === "loading" ? entry : current));
				return;
			}
			appliedRef.current[key] = request;
			update(() => entry);
		},
		[],
	);

	const retry = useCallback(
		(key: TaskMetadataCatalogKey, options?: { silent?: boolean }) => {
			// A caller may still hold the previous workspace's `retry`.
			if (workspaceId === null || workspaceId !== currentWorkspaceRef.current)
				return;
			void loadCatalog(key, workspaceId, options?.silent ?? false);
		},
		[loadCatalog, workspaceId],
	);

	useEffect(() => {
		currentWorkspaceRef.current = workspaceId;
		floorRef.current = requestRef.current;
		setState({ workspaceId, entries: loadingCatalogs() });
		if (workspaceId === null) return;
		const keys = Object.keys(LOADERS) as TaskMetadataCatalogKey[];
		for (const key of keys) {
			void loadCatalog(key, workspaceId);
		}
	}, [loadCatalog, workspaceId]);

	const value = useMemo<TaskMetadataCatalogs>(
		() => ({
			workspaceId,
			...(state.workspaceId === workspaceId
				? state.entries
				: loadingCatalogs()),
			retry,
		}),
		[state, workspaceId, retry],
	);

	return (
		<TaskMetadataCatalogContext.Provider value={value}>
			{children}
		</TaskMetadataCatalogContext.Provider>
	);
}

export function useTaskMetadataCatalogs(): TaskMetadataCatalogs {
	const value = useContext(TaskMetadataCatalogContext);
	if (!value) {
		throw new Error(
			"useTaskMetadataCatalogs must be used within TaskMetadataCatalogProvider",
		);
	}
	return value;
}
