import { ListTree, Plus } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { wipStatus } from "../../shared/formatting";
import type { Column } from "../../types";
import type { BoardViewMode } from "./boardViewPrefs";
import { columnTasks } from "./columnTasks";
import { backlogError, taskBacklog } from "./taskBacklog";
import ViewSwitcher from "./ViewSwitcher";

export function BoardHeaderStats({ columns }: { columns: Column[] | null }) {
	const { total, active, done } = useMemo(() => {
		let total = 0;
		let active = 0;
		let done = 0;
		for (const col of columns ?? []) {
			const tasks = columnTasks(col);
			total += tasks.length;
			for (const c of tasks) {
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

function NewTaskButton({
	columns,
	onNewTask,
}: {
	columns: Column[] | null;
	onNewTask: (id: number) => void;
}) {
	// Columns still loading: keep the action pending, announce nothing (#425).
	const loading = columns === null;
	const backlog = loading ? null : taskBacklog(columns);
	const error = loading ? null : backlogError(backlog);
	return (
		<>
			<button
				type="button"
				disabled={loading || !!error}
				aria-busy={loading || undefined}
				title={loading ? "Loading board…" : (error ?? "Create in Backlog")}
				onClick={() => {
					if (backlog && !error) onNewTask(backlog.id);
				}}
				className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-600 disabled:shadow-none"
			>
				<Plus size={16} aria-hidden />
				New task
			</button>
			{error && (
				<span role="status" className="text-sm text-muted">
					{error}
				</span>
			)}
		</>
	);
}

function SubtaskToggle({
	show,
	onChange,
}: {
	show: boolean;
	onChange: (show: boolean) => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={show}
			onClick={() => onChange(!show)}
			className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold transition-[scale,background-color,color] duration-150 ease-out hover:bg-neutral-900/5 focus-visible:outline-2 focus-visible:outline-primary-600 active:scale-[.97] motion-reduce:transition-none ${
				show
					? "bg-primary-100 text-primary-700"
					: "text-neutral-600 hover:text-ink"
			}`}
		>
			<ListTree size={14} aria-hidden />
			Show subtasks
		</button>
	);
}

export function BoardToolbar({
	columns,
	boardViewMode,
	setBoardViewMode,
	onNewTask,
	filters,
	subtasks,
	listTools,
}: {
	/** null while the board is still loading. */
	columns: Column[] | null;
	boardViewMode: BoardViewMode;
	/** Omit where the page switches views itself, as a project does (#480). */
	setBoardViewMode?: (mode: BoardViewMode) => void;
	onNewTask?: (columnId: number) => void;
	/** Card filter controls, shared by every Board view (#283). */
	filters?: ReactNode;
	/** The Board view's setting for Subtask cards (#476). */
	subtasks?: { show: boolean; onChange: (show: boolean) => void };
	listTools?: ReactNode;
}) {
	const hasColumns = !!columns?.length;
	const over = (columns ?? []).filter(
		(column) =>
			wipStatus(columnTasks(column).length, column.wipLimit) === "over",
	).length;

	return (
		<div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2.5 md:px-6">
			{setBoardViewMode && (
				<ViewSwitcher value={boardViewMode} onChange={setBoardViewMode} />
			)}
			{filters && (
				// One unit, so the divider never wraps away from the trigger.
				<div className="flex items-center gap-2">
					{setBoardViewMode && (
						<span aria-hidden className="h-5 w-px bg-neutral-200" />
					)}
					{filters}
				</div>
			)}
			{subtasks && <SubtaskToggle {...subtasks} />}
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
				{listTools}
				{onNewTask && <NewTaskButton columns={columns} onNewTask={onNewTask} />}
			</div>
		</div>
	);
}
