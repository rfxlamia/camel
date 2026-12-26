// #472 (R2): gives a project its own copy of the workspace's columns. It asks
// nothing first: "Use workspace columns" is the way back.
import { useState } from "react";
import { ApiError, api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { columnChangeFailure } from "./columnChangeFailure";

export function CustomizeColumnsButton({
	projectId,
	onChanged,
}: {
	projectId: number;
	onChanged: () => void;
}) {
	const { activeWorkspaceId } = useWorkspace();
	const showToast = useShowToast();
	const [pending, setPending] = useState(false);

	const customize = async () => {
		if (activeWorkspaceId === null) return;
		setPending(true);
		try {
			await api.customizeProjectColumns(activeWorkspaceId, projectId);
		} catch (err) {
			// Someone else has customized it: the Board only has to catch up.
			if (!(err instanceof ApiError) || err.code !== "workflow_customized") {
				showToast(columnChangeFailure(err), "error");
				setPending(false);
				return;
			}
		}
		onChanged();
	};

	return (
		<button
			type="button"
			disabled={pending}
			onClick={() => void customize()}
			className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
		>
			Customize columns
		</button>
	);
}
