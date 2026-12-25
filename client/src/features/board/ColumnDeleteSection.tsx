// The delete control of a column's settings and its confirmation.
import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import type { Column } from "../../types";
import { columnTasks } from "./columnTasks";
import DeleteColumnConfirmDialog from "./DeleteColumnConfirmDialog";

export function ColumnDeleteSection({
	column,
	refusal,
	onDeleteColumn,
}: {
	column: Column;
	/** Why the column cannot be deleted (#472). */
	refusal?: string;
	onDeleteColumn: (id: number) => Promise<void>;
}) {
	const [confirmDelete, setConfirmDelete] = useState(false);
	const reasonId = useId();

	return (
		<div className="border-t border-neutral-200 pt-2">
			<button
				type="button"
				onClick={() => setConfirmDelete(true)}
				disabled={refusal !== undefined}
				aria-describedby={refusal ? reasonId : undefined}
				className="inline-flex items-center gap-1.5 rounded-full border border-error-500 px-2.5 py-1 text-xs font-medium text-error-900 hover:bg-error-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error-500 disabled:cursor-not-allowed disabled:border-neutral-200 disabled:bg-neutral-100 disabled:text-neutral-500"
			>
				<Trash2 size={13} aria-hidden />
				Delete column
			</button>
			{refusal && (
				<p id={reasonId} className="mt-1 text-xs text-neutral-600">
					{refusal}
				</p>
			)}
			{confirmDelete && (
				<DeleteColumnConfirmDialog
					columnTitle={column.title}
					taskCount={columnTasks(column).length}
					subtaskCount={column.subtaskCount ?? 0}
					onConfirm={() => onDeleteColumn(column.id)}
					onClose={() => setConfirmDelete(false)}
				/>
			)}
		</div>
	);
}
