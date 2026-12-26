import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { useBoard } from "./BoardContext";
import type { BoardCardFilters } from "./boardCardFilters";
import type { WorkspaceSprints } from "./useWorkspaceSprints";

const PROJECT_EVENTS = new Set([
	"tracker.project.created",
	"tracker.project.updated",
	"tracker.project.deleted",
	"tracker.project.archived",
	"tracker.project.unarchived",
	"tracker.project.restored",
]);

/**
 * Keeps the project catalog, and the filters by project and sprint, in step
 * with what changed in another tab or by a teammate (#491, #409). Renders
 * nothing; it is a component because it must sit inside the catalog provider.
 */
export function BoardProjectCatalogSync({
	board: { subscribeTrackerEvents, connectionRevision },
	filters,
	sprints,
	onChange,
	focusAfterDropRef,
}: {
	board: Pick<
		ReturnType<typeof useBoard>,
		"subscribeTrackerEvents" | "connectionRevision"
	>;
	filters: BoardCardFilters;
	sprints: WorkspaceSprints;
	onChange: (filters: BoardCardFilters) => void;
	/** Takes focus when the dropped filter's badge had it. */
	focusAfterDropRef: RefObject<HTMLElement | null>;
}) {
	const { project, retry } = useTaskMetadataCatalogs();

	useEffect(
		() =>
			subscribeTrackerEvents((event) => {
				if (PROJECT_EVENTS.has(event.type)) retry("project", { silent: true });
			}),
		[subscribeTrackerEvents, retry],
	);

	// Events sent while the stream was down are lost, so a new connection reloads.
	const seenRevision = useRef(connectionRevision);
	useEffect(() => {
		if (seenRevision.current === connectionRevision) return;
		seenRevision.current = connectionRevision;
		retry("project", { silent: true });
	}, [connectionRevision, retry]);

	// A list that is loading or failed says nothing about whether it still exists.
	const { projectId, sprintId } = filters;
	const projectGone =
		projectId !== null &&
		(project.status === "empty" ||
			(project.status === "ready" &&
				!project.items.some((item) => item.id === projectId)));
	const sprintGone =
		sprintId !== null &&
		sprints.loaded &&
		!sprints.options.some(({ id }) => id === sprintId);

	// Layout effects, so neither the dead badge nor lost focus is ever painted.
	const focusedAtDrop = useRef<Element | null>(null);
	useLayoutEffect(() => {
		if (projectGone || sprintGone) {
			focusedAtDrop.current = document.activeElement;
			// In one change: a second one would bring the first filter back.
			onChange({
				...filters,
				...(projectGone && { projectId: null }),
				...(sprintGone && { sprintId: null }),
			});
			return;
		}
		const focused = focusedAtDrop.current;
		focusedAtDrop.current = null;
		if (focused && !focused.isConnected) focusAfterDropRef.current?.focus();
	}, [projectGone, sprintGone, filters, onChange, focusAfterDropRef]);

	return null;
}
