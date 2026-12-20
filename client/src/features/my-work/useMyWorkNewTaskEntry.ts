import { useCallback, useMemo, useState } from "react";
import {
	type MyWorkNavigationTarget,
	useMyWorkSourceNavigation,
} from "./myWorkSourceNavigation";
import type { CreatedTask } from "./useMyWorkNewTask";

/** Tracker paths need a key; board paths use the id and ignore it. */
function toNavigationTarget(
	created: CreatedTask | null,
): MyWorkNavigationTarget | null {
	if (!created) return null;
	if (created.source === "tracker" && !created.key) return null;
	return {
		id: created.id,
		key: created.key ?? "",
		source: created.source,
		workspaceId: created.workspaceId,
	};
}

/**
 * Page-level state for the New-task dialog: open flag, the last created task,
 * the list refresh after a create, and the explicit Open action. Creating
 * never touches the active workspace; only Open does, through the existing
 * guarded source navigation.
 */
export function useMyWorkNewTaskEntry(onListRefresh: () => void) {
	const [open, setOpen] = useState(false);
	const [lastCreated, setLastCreated] = useState<CreatedTask | null>(null);
	const target = useMemo(() => toNavigationTarget(lastCreated), [lastCreated]);
	const { handleSourceNavigation } = useMyWorkSourceNavigation(target);
	const openDialog = useCallback(() => setOpen(true), []);
	const closeDialog = useCallback(() => setOpen(false), []);
	const handleCreated = useCallback(
		(created: CreatedTask) => {
			setLastCreated(created);
			onListRefresh();
		},
		[onListRefresh],
	);
	const handleOpen = useCallback(() => {
		// Focus can block the switch; keep the dialog so Open stays available.
		if (handleSourceNavigation()) setOpen(false);
	}, [handleSourceNavigation]);
	return { open, openDialog, closeDialog, handleCreated, handleOpen };
}
