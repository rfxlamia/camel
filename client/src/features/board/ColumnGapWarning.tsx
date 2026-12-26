// #472 (R4): a workflow without a Backlog or a Done column, and the way to fix
// it. Nothing changes until the member presses the button.
import { useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { Select } from "../../shared/ui";
import type { Column } from "../../types";
import type { ColumnPatch } from "./boardTypes";
import { columnGaps } from "./columnLocks";

type Update = (id: number, patch: ColumnPatch) => Promise<void>;

function Repair({
	text,
	action,
	eligible,
	patch,
	onUpdateColumn,
}: {
	text: string;
	action: string;
	eligible: readonly Column[];
	patch: ColumnPatch;
	onUpdateColumn: Update;
}) {
	const [chosen, setChosen] = useState<number | null>(null);
	const [pending, setPending] = useState(false);
	// A refresh can take the chosen column away.
	const target = eligible.find((column) => column.id === chosen) ?? eligible[0];

	const apply = async () => {
		setPending(true);
		try {
			await onUpdateColumn(target.id, patch);
		} finally {
			setPending(false);
		}
	};

	return (
		<div className="flex flex-wrap items-center gap-2">
			<p>
				{target ? text : `${text} Add a column first, then choose it here.`}
			</p>
			{target && (
				<>
					<Select
						variant="compact"
						aria-label={`Column for "${action}"`}
						value={target.id}
						onChange={(e) => setChosen(Number(e.target.value))}
					>
						{eligible.map((column) => (
							<option key={column.id} value={column.id}>
								{column.title}
							</option>
						))}
					</Select>
					<button
						type="button"
						onClick={() => void apply()}
						disabled={pending}
						className={`${buttonSecondaryClass} h-9`}
					>
						{action}
					</button>
				</>
			)}
		</div>
	);
}

export function ColumnGapWarning({
	columns,
	onUpdateColumn,
}: {
	columns: readonly Column[];
	onUpdateColumn: Update;
}) {
	const gaps = columnGaps(columns);
	if (!gaps.backlog && !gaps.done) return null;
	return (
		<section
			aria-label="Missing columns"
			className="mx-6 mt-4 space-y-2 rounded-md bg-warning-100 px-4 py-3 text-sm text-warning-900"
		>
			{gaps.backlog && (
				<Repair
					text="This board has no Backlog column, so new tasks can't be created. The cards of the column you choose take the Backlog status."
					action="Set as Backlog"
					eligible={gaps.backlog}
					patch={{ statusRole: "backlog" }}
					onUpdateColumn={onUpdateColumn}
				/>
			)}
			{gaps.done && (
				<Repair
					text="This board has no Done column. Every card in the column you choose is marked completed."
					action="Mark as Done"
					eligible={gaps.done}
					patch={{ isDone: true }}
					onUpdateColumn={onUpdateColumn}
				/>
			)}
		</section>
	);
}

/**
 * The warning for whoever may repair what the Board shows. An inheriting
 * project's columns are the workspace's, repaired in Tasks by any member.
 */
export function BoardGapWarning({
	columns,
	onUpdateColumn,
	inheritingProject,
	readOnly,
	onSetUpColumns,
}: {
	columns: readonly Column[];
	onUpdateColumn: Update;
	inheritingProject: boolean;
	readOnly: boolean;
	onSetUpColumns: () => void;
}) {
	if (!inheritingProject) {
		return readOnly ? null : (
			<ColumnGapWarning columns={columns} onUpdateColumn={onUpdateColumn} />
		);
	}
	const gaps = columnGaps(columns);
	if (!gaps.backlog && !gaps.done) return null;
	const missing = [gaps.backlog && "Backlog", gaps.done && "Done"]
		.filter(Boolean)
		.join(" or ");
	return (
		<section
			aria-label="Missing columns"
			className="mx-6 mt-4 flex flex-wrap items-center gap-2 rounded-md bg-warning-100 px-4 py-3 text-sm text-warning-900"
		>
			<p>The workspace's columns have no {missing} column.</p>
			<button
				type="button"
				onClick={onSetUpColumns}
				className={`${buttonSecondaryClass} h-9`}
			>
				Fix in Tasks
			</button>
		</section>
	);
}
