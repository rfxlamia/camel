// #472 (R5): the cards of the column that goes. Checked cards move, the rest
// are deleted.
import { useId } from "react";
import { Select } from "../../shared/ui";
import type { ColumnDeletionPreview } from "./columnDeletion";

export function DeletionChecklist({
	preview,
	checked,
	toColumnId,
	onCheck,
	onDestination,
}: {
	preview: ColumnDeletionPreview;
	checked: ReadonlySet<number>;
	toColumnId: number | null;
	onCheck: (next: Set<number>) => void;
	onDestination: (id: number | null) => void;
}) {
	const id = useId();
	const all = preview.cards.every((card) => checked.has(card.id));

	const toggle = (cardId: number) => {
		const next = new Set(checked);
		if (!next.delete(cardId)) next.add(cardId);
		onCheck(next);
	};

	return (
		<div className="mt-3 space-y-3 text-sm">
			<p className="text-muted">
				Check the cards to keep and choose where they move. Unchecked cards are
				deleted.
			</p>
			<label className="flex items-center gap-2 font-medium">
				<input
					type="checkbox"
					checked={all}
					onChange={() =>
						onCheck(new Set(all ? [] : preview.cards.map((card) => card.id)))
					}
				/>
				Choose all
			</label>
			<ul className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-line p-2">
				{preview.cards.map((card) => {
					const needs = card.holdsSubtasks && !checked.has(card.id);
					const reason = `${id}-${card.id}`;
					return (
						<li key={card.id}>
							<label className="flex items-start gap-2">
								<input
									type="checkbox"
									className="mt-1"
									checked={checked.has(card.id)}
									onChange={() => toggle(card.id)}
									aria-describedby={needs ? reason : undefined}
								/>
								<span className="break-words">
									<span className="text-muted">
										{card.type === "subtask" ? "Subtask" : "Task"} {card.key}
									</span>{" "}
									{card.title}
								</span>
							</label>
							{needs && (
								<p id={reason} className="ml-6 text-warning-900 text-xs">
									It has Subtasks, so it cannot be deleted here. Check it to
									move it.
								</p>
							)}
						</li>
					);
				})}
			</ul>
			<label className="flex flex-wrap items-center gap-2">
				Move checked cards to
				<Select
					variant="compact"
					value={toColumnId ?? ""}
					required={checked.size > 0}
					onChange={(e) =>
						onDestination(e.target.value ? Number(e.target.value) : null)
					}
				>
					<option value="">Choose a column</option>
					{preview.destinations.map((column) => (
						<option key={column.id} value={column.id}>
							{column.title}
						</option>
					))}
				</Select>
			</label>
		</div>
	);
}
