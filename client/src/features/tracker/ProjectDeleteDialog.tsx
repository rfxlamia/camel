// #472 (R10): deleting a project. A customized one first asks where the cards
// of each of its columns go.
import { api } from "../../api";
import { ColumnReturnDialog } from "./ColumnReturnDialog";
import type { ProjectDeletionChoices } from "./projectDeletion";

interface Props {
	workspaceId: number;
	projectId: number;
	description: string;
	/** Rejects with `project_delete` when the preview is outdated. */
	onConfirm: (choices?: ProjectDeletionChoices) => Promise<void>;
	onCancel: () => void;
}

export function ProjectDeleteDialog({
	workspaceId,
	projectId,
	description,
	onConfirm,
	onCancel,
}: Props) {
	return (
		<ColumnReturnDialog
			ariaLabel="Confirm delete project"
			title="Delete this project?"
			description={description}
			load={() => api.getTrackerProjectDeletion(workspaceId, projectId)}
			onConfirm={(preview, moveColumns) =>
				onConfirm(preview.columns && { confirm: preview.token, moveColumns })
			}
			onCancel={onCancel}
		/>
	);
}
