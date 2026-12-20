import { ColumnsRetry, WorkspaceSelect } from "./MyWorkNewTaskTargetControls";
import type { NewTaskTarget } from "./myWorkNewTaskDefaults";
import type { NewTaskColumnsState } from "./useMyWorkNewTaskColumns";

export interface MyWorkNewTaskTargetFieldsProps {
	workspaces: ReadonlyArray<{ id: number; name: string }>;
	target: NewTaskTarget | null;

	columns: NewTaskColumnsState;

	unavailable: string | null;
	pending: boolean;
	columnError?: string;
	onTargetChange: (next: NewTaskTarget) => void;

	onRetryColumns: () => void;
}

export function MyWorkNewTaskTargetFields(
	props: MyWorkNewTaskTargetFieldsProps,
) {
	const { target, columns, pending, columnError } = props;
	const message = columnError ?? props.unavailable;
	return (
		<div className="flex flex-wrap items-end gap-3">
			<WorkspaceSelect
				workspaces={props.workspaces}
				workspaceId={target?.workspaceId ?? ""}
				disabled={pending}
				onChange={(workspaceId) =>
					props.onTargetChange({ workspaceId, destination: "board" })
				}
			/>
			{columns.status === "failed" ? (
				<ColumnsRetry onRetry={props.onRetryColumns} />
			) : (
				columns.status === "ready" &&
				(message ? (
					<div role="alert" className="text-sm text-error-900">
						<span>{message}</span>{" "}
						<button
							type="button"
							className="underline"
							onClick={props.onRetryColumns}
						>
							Retry
						</button>
					</div>
				) : (
					<span className="text-sm text-muted">Backlog</span>
				))
			)}
		</div>
	);
}
