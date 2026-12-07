import { Plus } from "lucide-react";
import { useId, useMemo, useRef } from "react";
import { wipStatus } from "../../shared/formatting";
import type { Column } from "../../types";
import type { BoardViewMode } from "./boardViewPrefs";
import ViewSwitcher from "./ViewSwitcher";

export function BoardHeaderStats({ columns }: { columns: Column[] | null }) {
	const { total, active, done } = useMemo(() => {
		let total = 0;
		let active = 0;
		let done = 0;
		for (const col of columns ?? []) {
			total += col.cards.length;
			for (const c of col.cards) {
				if (c.doneAt) done++;
				else if (c.startedAt) active++;
			}
		}
		return { total, active, done };
	}, [columns]);

	if (!columns?.length) return null;
	const percentage = total > 0 ? Math.round((done / total) * 100) : 0;

	return (
		<div
			role="group"
			aria-label="Board statistics"
			className="inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-white px-3 py-1.5 shadow-sm"
		>
			<div className="flex items-center gap-2.5">
				<div
					role="img"
					aria-label={`${percentage}% complete`}
					className="grid size-11 shrink-0 place-items-center rounded-full"
					style={{
						background: `conic-gradient(var(--color-accent-400) ${percentage}%, var(--color-neutral-200) 0)`,
					}}
				>
					<span
						aria-hidden
						className="grid size-9 place-items-center rounded-full bg-white text-xs font-bold tabular-nums text-ink"
					>
						{percentage}%
					</span>
				</div>
				<div className="flex flex-col leading-tight">
					<span className="text-sm text-neutral-600">Board progress</span>
					<span className="text-sm font-bold tabular-nums text-ink">
						{done} / {total}{" "}
						<span className="font-normal text-neutral-600">cards</span>
					</span>
				</div>
			</div>
			<span className="whitespace-nowrap border-l border-neutral-200 pl-3 text-sm tabular-nums text-neutral-600">
				{active} in progress
			</span>
		</div>
	);
}

function canAddToColumn(column: Column) {
	const status = wipStatus(column.cards.length, column.wipLimit);
	return status === "under" || status === "unlimited";
}

function NewTaskButton({
	columns,
	onNewTask,
}: {
	columns: Column[];
	onNewTask: (columnId: number) => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const hasDestination = columns.some(canAddToColumn);

	return (
		<>
			<button
				type="button"
				aria-haspopup="dialog"
				disabled={!hasDestination}
				title={hasDestination ? undefined : "No column can accept a new task"}
				onClick={() => ref.current?.showModal()}
				className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-600 disabled:shadow-none"
			>
				<Plus size={16} aria-hidden />
				New task
			</button>
			<dialog
				ref={ref}
				aria-labelledby={titleId}
				className="m-auto w-11/12 max-w-sm rounded-lg border border-neutral-200 bg-white p-4 text-ink shadow-lg backdrop:bg-neutral-900/40"
			>
				<h2 id={titleId} className="mb-3 text-base font-semibold">
					New task
				</h2>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						const selectedId = Number(
							new FormData(event.currentTarget).get("column"),
						);
						const column = columns.find((entry) => entry.id === selectedId);
						if (!column || !canAddToColumn(column)) return;
						ref.current?.close();
						onNewTask(column.id);
					}}
				>
					<label className="block text-sm font-medium">
						Column
						<select
							name="column"
							required
							defaultValue=""
							className="mt-1 block w-full rounded-md border border-neutral-500 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							<option value="" disabled>
								Select a column
							</option>
							{columns.map((column) => {
								const unavailable = !canAddToColumn(column);
								return (
									<option
										key={column.id}
										value={column.id}
										disabled={unavailable}
									>
										{column.title}
										{unavailable ? " · WIP limit reached" : ""}
									</option>
								);
							})}
						</select>
					</label>
					<div className="mt-4 flex justify-end gap-2">
						<button
							type="button"
							className="rounded-full px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
							onClick={() => ref.current?.close()}
						>
							Cancel
						</button>
						<button
							type="submit"
							className="rounded-full bg-ink px-3 py-2 text-sm font-semibold text-white hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							Continue
						</button>
					</div>
				</form>
			</dialog>
		</>
	);
}

export function BoardToolbar({
	columns,
	boardViewMode,
	setBoardViewMode,
	onNewTask,
}: {
	columns: Column[];
	boardViewMode: BoardViewMode;
	setBoardViewMode: (mode: BoardViewMode) => void;
	onNewTask?: (columnId: number) => void;
}) {
	const hasColumns = columns.length > 0;
	const over = columns.filter(
		(column) => wipStatus(column.cards.length, column.wipLimit) === "over",
	).length;

	return (
		<div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2.5 md:px-6">
			<ViewSwitcher value={boardViewMode} onChange={setBoardViewMode} />
			<div className="ml-auto flex flex-wrap items-center gap-2">
				{hasColumns &&
					(over > 0 ? (
						<span className="inline-flex items-center gap-1.5 rounded-md bg-error-100 px-2.5 py-1 text-xs font-medium text-error-900">
							<span
								className="h-1.5 w-1.5 rounded-full bg-error-500"
								aria-hidden
							/>
							WIP over in {over} column{over === 1 ? "" : "s"}
						</span>
					) : (
						<span className="inline-flex items-center gap-1.5 rounded-md bg-success-100 px-2.5 py-1 text-xs font-medium text-success-900">
							<span
								className="h-1.5 w-1.5 rounded-full bg-success-500"
								aria-hidden
							/>
							Flow healthy
						</span>
					))}
				{onNewTask && <NewTaskButton columns={columns} onNewTask={onNewTask} />}
			</div>
		</div>
	);
}
