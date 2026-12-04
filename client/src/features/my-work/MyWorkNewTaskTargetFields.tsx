import {
	ColumnField,
	ColumnNotes,
	ColumnsRetry,
	DestinationToggle,
	StartsInNote,
	WorkspaceSelect,
} from "./MyWorkNewTaskTargetControls";
import type {
	NewTaskDestination,
	NewTaskTarget,
} from "./myWorkNewTaskDefaults";
import type { NewTaskColumnsState } from "./useMyWorkNewTaskColumns";

export interface MyWorkNewTaskTargetFieldsProps {
	workspaces: ReadonlyArray<{ id: number; name: string }>;
	target: NewTaskTarget | null;
	destination: NewTaskDestination;
	columns: NewTaskColumnsState;
	columnId: number | null;
	statusUnset: boolean;
	boardAvailable: boolean;
	pending: boolean;
	columnError?: string;
	onTargetChange: (next: NewTaskTarget) => void;
	onColumnChange: (columnId: number) => void;
	onRetryColumns: () => void;
}

export function MyWorkNewTaskTargetFields(
	props: MyWorkNewTaskTargetFieldsProps,
) {
	const { target, destination, columns, pending, columnError } = props;
	const boardBlocked = columns.status === "ready" && !props.boardAvailable;
	const onBoard = destination === "board";
	return (
		<div className="flex flex-wrap items-end gap-3">
			<WorkspaceSelect
				workspaces={props.workspaces}
				workspaceId={target?.workspaceId ?? ""}
				disabled={pending}
				onChange={(workspaceId) =>
					props.onTargetChange({ workspaceId, destination })
				}
			/>
			<DestinationToggle
				destination={destination}
				pending={pending}
				boardBlocked={boardBlocked}
				onChange={(next) =>
					target && props.onTargetChange({ ...target, destination: next })
				}
			/>
			{onBoard && columns.status === "ready" && (
				<ColumnField
					columns={columns}
					columnId={props.columnId}
					pending={pending}
					error={columnError}
					onChange={props.onColumnChange}
				/>
			)}
			{onBoard && columns.status === "failed" && (
				<ColumnsRetry onRetry={props.onRetryColumns} />
			)}
			<ColumnNotes boardBlocked={boardBlocked} columnError={columnError} />
			{!onBoard && props.statusUnset && <StartsInNote />}
		</div>
	);
}
