import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { useBoard } from "./BoardContext";
import type { BoardCardFilters } from "./boardCardFilters";

const PROJECT_EVENTS = new Set([
	"tracker.project.created",
	"tracker.project.updated",
	"tracker.project.deleted",
]);

/**
 * Keeps the project catalog, and the filter that picks from it, in step with
 * projects changed in another tab or by a teammate (#491). Renders nothing; it
 * is a component because it must sit inside the catalog provider.
 */
export function BoardProjectCatalogSync({
	board: { subscribeTrackerEvents, connectionRevision },
	filters,
	onChange,
	focusAfterDropRef,
}: {
	board: Pick<
		ReturnType<typeof useBoard>,
		"subscribeTrackerEvents" | "connectionRevision"
	>;
	filters: BoardCardFilters;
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
	const { projectId } = filters;
	const gone =
		projectId !== null &&
		(project.status === "empty" ||
			(project.status === "ready" &&
				!project.items.some((item) => item.id === projectId)));

	// Layout effects, so neither the dead badge nor lost focus is ever painted.
	const focusedAtDrop = useRef<Element | null>(null);
	useLayoutEffect(() => {
		if (gone) {
			focusedAtDrop.current = document.activeElement;
			onChange({ ...filters, projectId: null });
			return;
		}
		const focused = focusedAtDrop.current;
		focusedAtDrop.current = null;
		if (focused && !focused.isConnected) focusAfterDropRef.current?.focus();
	}, [gone, filters, onChange, focusAfterDropRef]);

	return null;
}
