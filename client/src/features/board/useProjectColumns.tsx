// #472 (R3): makes the shared Board show a project's workflow while its Board is
// open, and says who can only look at the column settings.
import { useLayoutEffect } from "react";
import { CustomizeColumnsButton } from "../tracker";
import type { useBoard } from "./BoardContext";

export const INHERITED_COLUMNS_REASON =
	"This project uses the workspace's columns. Change them in Tasks.";
export const MANAGED_COLUMNS_REASON =
	"Only Owners, Admins and this project's managers can change its columns.";

/** Why the settings are read-only, or undefined when they can be changed. */
export function useProjectColumns(
	board: ReturnType<typeof useBoard>,
	project: { id: number; canManage?: boolean } | undefined,
) {
	const { columns, setProjectScope } = board;
	const id = project?.id;
	// Before paint, so the other workflow never flashes by.
	useLayoutEffect(() => {
		if (id === undefined) return;
		setProjectScope?.(id);
		return () => setProjectScope?.(null);
	}, [id, setProjectScope]);
	if (!project) return undefined;
	if (!columns?.[0]?.projectId) {
		if (!project.canManage || !columns?.length) return INHERITED_COLUMNS_REASON;
		return (
			<>
				{INHERITED_COLUMNS_REASON}
				<span className="mt-2 block">
					<CustomizeColumnsButton
						projectId={project.id}
						onChanged={board.refresh}
					/>
				</span>
			</>
		);
	}
	return project.canManage ? undefined : MANAGED_COLUMNS_REASON;
}
