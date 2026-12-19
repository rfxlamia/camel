import { Plus } from "lucide-react";
import { type ReactNode, useId, useMemo, useRef } from "react";
import { wipStatus } from "../../shared/formatting";
import { Select } from "../../shared/ui";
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
			className="inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-surface px-3 py-1.5 shadow-sm"
		>
			<div className="flex items-center gap-2.5">
				<div
					role="img"
					aria-label={`${percentage}% complete`}
					className="grid size-11 shrink-0 place-items-center rounded-pill"
					style={{
						background: `conic-gradient(var(--color-accent-400) ${percentage}%, var(--ui-line) 0)`,
					}}
				>
					<span
						aria-hidden
						className="grid size-9 place-items-center rounded-pill bg-surface text-xs font-bold tabular-nums text-content"
					>
						{percentage}%
					</span>
				</div>
				<div className="flex flex-col leading-tight">
					<span className="text-sm text-muted">Board progress</span>
					<span className="text-sm font-bold tabular-nums text-content">
						{done} / {total}{" "}
						<span className="font-normal text-muted">cards</span>
					</span>
				</div>
			</div>
			<span className="whitespace-nowrap border-l border-line pl-3 text-sm tabular-nums text-muted">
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
						<Select
							name="column"
							required
							defaultValue=""
							className="mt-1 w-full"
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
						</Select>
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
	filters,
}: {
	columns: Column[];
	boardViewMode: BoardViewMode;
	setBoardViewMode: (mode: BoardViewMode) => void;
	onNewTask?: (columnId: number) => void;
	/** Card filter controls, shared by every Board view (#283). */
	filters?: ReactNode;
}) {
	const hasColumns = columns.length > 0;
	const over = columns.filter(
		(column) => wipStatus(column.cards.length, column.wipLimit) === "over",
	).length;

	return (
		<div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2.5 md:px-6">
			<ViewSwitcher value={boardViewMode} onChange={setBoardViewMode} />
			{filters && (
				// One unit, so the divider never wraps away from the trigger.
				<div className="flex items-center gap-2">
					<span aria-hidden className="h-5 w-px bg-neutral-200" />
					{filters}
				</div>
			)}
			<div className="ml-auto flex flex-wrap items-center gap-2">
				{/* Only a problem earns a chip; a calm board shows nothing. */}
				{hasColumns && over > 0 && (
					<span className="inline-flex items-center gap-1.5 rounded-md bg-error-100 px-2.5 py-1 text-xs font-medium text-error-900">
						<span
							className="h-1.5 w-1.5 rounded-full bg-error-500"
							aria-hidden
						/>
						WIP over in {over} column{over === 1 ? "" : "s"}
					</span>
				)}
				{onNewTask && <NewTaskButton columns={columns} onNewTask={onNewTask} />}
			</div>
		</div>
	);
}
