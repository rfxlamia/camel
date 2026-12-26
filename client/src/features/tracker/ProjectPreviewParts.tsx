import { MoveColumnFields } from "../../shared/MoveTaskFields";
import type { MoveColumns } from "../../shared/workItemPrompts";
import type { ChosenColumns } from "./columnReturn";

export function ProjectPreviewNote({ note }: { note: string | null }) {
	return (
		note && (
			<p role="alert" className="mt-2 text-sm text-warning-900">
				{note}
			</p>
		)
	);
}

export function ReturnColumns({
	columns,
	chosen,
	onChange,
}: {
	columns: MoveColumns;
	chosen: ChosenColumns;
	onChange: (chosen: ChosenColumns) => void;
}) {
	return (
		<>
			<p className="mt-3 text-neutral-600 text-sm">
				Cards of its own columns move to these columns:
			</p>
			<MoveColumnFields
				columns={columns}
				chosen={chosen}
				onChoose={(from, to) => onChange({ ...chosen, [from]: to })}
			/>
		</>
	);
}
