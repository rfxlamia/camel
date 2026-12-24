import { type MutableRefObject, useCallback, useRef, useState } from "react";
import {
	readShowBoardSubtasks,
	writeShowBoardSubtasks,
} from "./boardSubtaskPrefs";

/**
 * Whether the Board shows Subtask cards (#476), remembered per workspace on
 * this device. The ref is what the next Board request must use: it already has
 * the new value before the render that follows a change.
 */
export function useBoardSubtaskSetting(workspaceId: number | null): {
	showSubtasks: boolean;
	showSubtasksRef: MutableRefObject<boolean>;
	saveShowSubtasks: (show: boolean) => void;
} {
	const [state, setState] = useState(() => ({
		workspaceId,
		show: readShowBoardSubtasks(workspaceId),
	}));
	let current = state;
	// Read during render, so the new workspace's first request already has it.
	if (state.workspaceId !== workspaceId) {
		current = { workspaceId, show: readShowBoardSubtasks(workspaceId) };
		setState(current);
	}
	const showSubtasksRef = useRef(current.show);
	showSubtasksRef.current = current.show;
	const saveShowSubtasks = useCallback(
		(show: boolean) => {
			showSubtasksRef.current = show;
			writeShowBoardSubtasks(workspaceId, show);
			setState({ workspaceId, show });
		},
		[workspaceId],
	);
	return { showSubtasks: current.show, showSubtasksRef, saveShowSubtasks };
}
