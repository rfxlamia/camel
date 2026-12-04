import { useCallback, useState } from "react";
import type { CreatedTask } from "./useMyWorkNewTask";

/**
 * Page-level state for the New-task dialog: open flag, the last created task,
 * and the list refresh after a create. It never touches the active workspace.
 */
export function useMyWorkNewTaskEntry(onListRefresh: () => void) {
	const [open, setOpen] = useState(false);
	const [lastCreated, setLastCreated] = useState<CreatedTask | null>(null);
	const openDialog = useCallback(() => setOpen(true), []);
	const closeDialog = useCallback(() => setOpen(false), []);
	const handleCreated = useCallback(
		(created: CreatedTask) => {
			setLastCreated(created);
			onListRefresh();
		},
		[onListRefresh],
	);
	return { open, lastCreated, openDialog, closeDialog, handleCreated };
}
