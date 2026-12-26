// The choices of the move dialog (#472): the project, and where the cards of
// each column go when the two workflows differ.
import { FormField, Select } from "./ui";
import type { EpicMove, MoveColumns, ProjectMove } from "./workItemPrompts";

export function MoveProjectField({
	move,
	onPick,
	selectRef,
}: {
	move: ProjectMove | EpicMove;
	onPick: (projectId: number | null) => void;
	selectRef: React.Ref<HTMLSelectElement>;
}) {
	const { from, to, projects } = move;
	return (
		<FormField id="move-project" label="Project" className="mt-3">
			{(field) => (
				<Select
					{...field}
					ref={selectRef}
					value={to?.id ?? ""}
					onChange={(e) => onPick(Number(e.target.value) || null)}
				>
					{/* Only a Task that has a project can leave it. */}
					{from && !("tasks" in move) && <option value="">No project</option>}
					{projects
						.filter((project) => project.id !== from?.id)
						.map((project) => (
							<option key={project.id} value={project.id}>
								{project.name}
							</option>
						))}
				</Select>
			)}
		</FormField>
	);
}

export function MoveColumnFields({
	columns: { destinations, rows },
	chosen,
	onChoose,
}: {
	columns: MoveColumns;
	chosen: Record<number, number>;
	onChoose: (from: number, to: number) => void;
}) {
	return (
		<div className="mt-3 max-h-64 space-y-3 overflow-y-auto">
			{rows.map(({ from, cards }) => {
				const status = destinations.find(
					(column) => column.id === chosen[from.id],
				)?.status;
				return (
					<FormField
						key={from.id}
						id={`move-column-${from.id}`}
						label={`${from.title} (${cards})`}
						hint={
							status && status !== from.status
								? `Status changes to ${status}`
								: undefined
						}
					>
						{(field) => (
							<Select
								{...field}
								value={chosen[from.id] ?? ""}
								onChange={(e) => onChoose(from.id, Number(e.target.value))}
							>
								<option value="" disabled>
									Choose a column
								</option>
								{destinations.map((column) => (
									<option key={column.id} value={column.id}>
										{column.title}
									</option>
								))}
							</Select>
						)}
					</FormField>
				);
			})}
		</div>
	);
}
