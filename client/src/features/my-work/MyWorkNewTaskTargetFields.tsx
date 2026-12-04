import { useEffect, useRef } from "react";
import type {
	NewTaskDestination,
	NewTaskTarget,
} from "./myWorkNewTaskDefaults";
import type { NewTaskColumnsState } from "./useMyWorkNewTaskColumns";

const SELECT =
	"h-9 min-w-0 rounded-md border border-neutral-300 bg-white px-2 text-neutral-900 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";
const LABEL = "font-medium text-neutral-600 text-xs";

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

function toggleClass(pressed: boolean) {
	return `h-8 rounded-md px-3 font-medium text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
		pressed
			? "bg-primary-100 text-primary-700"
			: "text-neutral-600 hover:bg-neutral-100"
	}`;
}

export function MyWorkNewTaskTargetFields({
	workspaces,
	target,
	destination,
	columns,
	columnId,
	statusUnset,
	boardAvailable,
	pending,
	columnError,
	onTargetChange,
	onColumnChange,
	onRetryColumns,
}: MyWorkNewTaskTargetFieldsProps) {
	const columnRef = useRef<HTMLSelectElement>(null);
	useEffect(() => {
		if (columnError) columnRef.current?.focus();
	}, [columnError]);
	const boardBlocked = columns.status === "ready" && !boardAvailable;
	const workspaceId = target?.workspaceId ?? "";
	const choose = (next: NewTaskDestination) => {
		if (target) onTargetChange({ ...target, destination: next });
	};
	const sortedColumns = [...columns.items].sort(
		(a, b) => a.position - b.position,
	);

	return (
		<div className="flex flex-wrap items-end gap-3">
			<div className="flex flex-col gap-1">
				<label htmlFor="my-work-new-task-workspace" className={LABEL}>
					Workspace
				</label>
				<select
					id="my-work-new-task-workspace"
					value={workspaceId}
					onChange={(e) =>
						onTargetChange({
							workspaceId: Number(e.target.value),
							destination,
						})
					}
					disabled={pending}
					className={SELECT}
				>
					{workspaces.map((w) => (
						<option key={w.id} value={w.id}>
							{w.name}
						</option>
					))}
				</select>
			</div>
			<div className="flex flex-col gap-1">
				<span id="my-work-new-task-destination" className={LABEL}>
					Destination
				</span>
				<div
					role="group"
					aria-labelledby="my-work-new-task-destination"
					className="inline-flex h-9 items-center gap-0.5 rounded-md border border-neutral-200 bg-neutral-100 p-0.5"
				>
					<button
						type="button"
						aria-pressed={destination === "board"}
						disabled={pending || boardBlocked}
						aria-describedby={
							boardBlocked ? "my-work-new-task-board-reason" : undefined
						}
						onClick={() => choose("board")}
						className={toggleClass(destination === "board")}
					>
						Board
					</button>
					<button
						type="button"
						aria-pressed={destination === "tracker"}
						disabled={pending}
						onClick={() => choose("tracker")}
						className={toggleClass(destination === "tracker")}
					>
						Tracker
					</button>
				</div>
			</div>
			{destination === "board" && columns.status === "ready" && (
				<div className="flex flex-col gap-1">
					<label htmlFor="my-work-new-task-column" className={LABEL}>
						Column
					</label>
					<select
						id="my-work-new-task-column"
						ref={columnRef}
						value={columnId ?? ""}
						onChange={(e) => onColumnChange(Number(e.target.value))}
						disabled={pending}
						aria-invalid={columnError ? true : undefined}
						aria-describedby={
							columnError ? "my-work-new-task-column-error" : undefined
						}
						className={SELECT}
					>
						{sortedColumns.map((c) => (
							<option key={c.id} value={c.id}>
								{c.title}
							</option>
						))}
					</select>
				</div>
			)}
			{destination === "board" && columns.status === "failed" && (
				<div className="flex h-9 items-center gap-2 self-end text-neutral-600 text-sm">
					<span>Couldn't load columns.</span>
					<button
						type="button"
						onClick={onRetryColumns}
						className="rounded-md px-2 py-1 font-medium text-primary-600 text-sm hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						Retry
					</button>
				</div>
			)}
			{boardBlocked && (
				<p
					id="my-work-new-task-board-reason"
					className="basis-full text-neutral-600 text-xs"
				>
					This workspace has no open board columns
				</p>
			)}
			{columnError && (
				<p
					id="my-work-new-task-column-error"
					role="alert"
					className="basis-full font-medium text-error-900 text-xs"
				>
					{columnError}
				</p>
			)}
			{destination === "tracker" && statusUnset && (
				<div className="flex flex-col gap-1">
					<span className={LABEL}>Starts in</span>
					<span className="inline-flex h-9 items-center text-neutral-700 text-sm">
						Backlog (default)
					</span>
				</div>
			)}
		</div>
	);
}
