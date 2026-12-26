// #472 (R2, R6): which columns a project's Board uses, and the change to the
// other ones, for the people who manage the project.
import { useState } from "react";
import { ApiError, api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { Column } from "../../types";
import { ColumnReturnDialog } from "./ColumnReturnDialog";
import { CustomizeColumnsButton } from "./CustomizeColumnsButton";
import { columnChangeFailure } from "./columnChangeFailure";
import {
	cancelColumnFocus,
	columnFocusRef,
	requestColumnFocus,
} from "./focusColumnAction";

interface Props {
	project: { id: number; canManage?: boolean } | undefined;
	/** The columns the Board shows; `null` while they load. */
	columns: readonly Column[] | null;
	onChanged: () => void;
}

const barClass =
	"mx-6 mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-600";

export function ProjectWorkflowBar({ project, columns, onChanged }: Props) {
	const { activeWorkspaceId } = useWorkspace();
	if (!project?.canManage || !columns?.length) return null;
	if (activeWorkspaceId === null) return null;
	if (!columns[0].projectId) {
		return (
			<div className={barClass}>
				<p>This project uses the workspace's columns.</p>
				<CustomizeColumnsButton
					projectId={project.id}
					onChanged={onChanged}
					buttonRef={columnFocusRef(project.id, "customize")}
				/>
			</div>
		);
	}
	return (
		<OwnColumns
			workspaceId={activeWorkspaceId}
			projectId={project.id}
			onChanged={onChanged}
		/>
	);
}

/** Unmounts with the project's columns, and so does its open dialog. */
function OwnColumns({
	workspaceId,
	projectId,
	onChanged,
}: {
	workspaceId: number;
	projectId: number;
	onChanged: () => void;
}) {
	const showToast = useShowToast();
	const [open, setOpen] = useState(false);

	/** The Board loads the columns the project has now. */
	const finish = () => {
		setOpen(false);
		onChanged();
	};
	/** True when someone else has returned the project already. */
	const returned = (err: unknown) => {
		if (!(err instanceof ApiError) || err.code !== "workflow_inherited") {
			return false;
		}
		requestColumnFocus(projectId, "customize");
		finish();
		return true;
	};

	return (
		<div className={barClass}>
			<p>This project has its own columns.</p>
			<button
				ref={columnFocusRef(projectId, "workspace")}
				type="button"
				onClick={() => setOpen(true)}
				className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
			>
				Use workspace columns
			</button>
			{open && (
				<ColumnReturnDialog
					ariaLabel="Use workspace columns?"
					title="Use workspace columns?"
					description="Its cards move to the workspace columns and this project's own columns are removed."
					confirmLabel="Use workspace columns"
					load={() => api.getProjectColumnReturn(workspaceId, projectId)}
					onLoadError={returned}
					onCancel={() => setOpen(false)}
					onConfirm={async ({ token }, moveColumns) => {
						requestColumnFocus(projectId, "customize");
						try {
							await api.returnProjectColumns(workspaceId, projectId, {
								confirm: token,
								moveColumns,
							});
							finish();
						} catch (err) {
							if (returned(err)) return;
							cancelColumnFocus();
							if (err instanceof ApiError && err.code === "workflow_return") {
								throw err;
							}
							showToast(columnChangeFailure(err), "error");
						}
					}}
				/>
			)}
		</div>
	);
}
