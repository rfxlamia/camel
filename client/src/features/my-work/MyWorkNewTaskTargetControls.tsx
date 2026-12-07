import { useEffect, useRef } from "react";
import { inputBaseClass, inputOkClass } from "../../shared/atomClasses";
import type { NewTaskDestination } from "./myWorkNewTaskDefaults";
import { FOCUS_RING } from "./myWorkNewTaskStyles";
import type { NewTaskColumnsState } from "./useMyWorkNewTaskColumns";

const SELECT = `h-9 min-w-0 px-2 text-sm ${inputBaseClass} ${inputOkClass}`;
const LABEL = "font-medium text-neutral-600 text-xs";

export function WorkspaceSelect({
	workspaces,
	workspaceId,
	disabled,
	onChange,
}: {
	workspaces: ReadonlyArray<{ id: number; name: string }>;
	workspaceId: number | "";
	disabled: boolean;
	onChange: (workspaceId: number) => void;
}) {
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor="my-work-new-task-workspace" className={LABEL}>
				Workspace
			</label>
			<select
				id="my-work-new-task-workspace"
				value={workspaceId}
				onChange={(e) => onChange(Number(e.target.value))}
				disabled={disabled}
				className={SELECT}
			>
				{workspaces.map((w) => (
					<option key={w.id} value={w.id}>
						{w.name}
					</option>
				))}
			</select>
		</div>
	);
}

function toggleClass(pressed: boolean) {
	return `h-8 rounded-md px-3 font-medium text-sm transition-colors ${FOCUS_RING} ${
		pressed
			? "bg-primary-100 text-primary-700"
			: "text-neutral-600 hover:bg-neutral-100"
	}`;
}

export function DestinationToggle({
	destination,
	pending,
	boardBlocked,
	onChange,
}: {
	destination: NewTaskDestination;
	pending: boolean;
	boardBlocked: boolean;
	onChange: (next: NewTaskDestination) => void;
}) {
	return (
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
					onClick={() => onChange("board")}
					className={toggleClass(destination === "board")}
				>
					Board
				</button>
				<button
					type="button"
					aria-pressed={destination === "tracker"}
					disabled={pending}
					onClick={() => onChange("tracker")}
					className={toggleClass(destination === "tracker")}
				>
					Tracker
				</button>
			</div>
		</div>
	);
}

export function ColumnField({
	columns,
	columnId,
	pending,
	error,
	onChange,
}: {
	columns: NewTaskColumnsState;
	columnId: number | null;
	pending: boolean;
	error?: string;
	onChange: (columnId: number) => void;
}) {
	const ref = useRef<HTMLSelectElement>(null);
	useEffect(() => {
		if (error) ref.current?.focus();
	}, [error]);
	const sorted = [...columns.items].sort((a, b) => a.position - b.position);
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor="my-work-new-task-column" className={LABEL}>
				Column
			</label>
			<select
				id="my-work-new-task-column"
				ref={ref}
				value={columnId ?? ""}
				onChange={(e) => onChange(Number(e.target.value))}
				disabled={pending}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? "my-work-new-task-column-error" : undefined}
				className={SELECT}
			>
				{sorted.map((c) => (
					<option key={c.id} value={c.id}>
						{c.title}
					</option>
				))}
			</select>
		</div>
	);
}

export function ColumnsRetry({ onRetry }: { onRetry: () => void }) {
	return (
		<div className="flex h-9 items-center gap-2 self-end text-neutral-600 text-sm">
			<span>Couldn't load columns.</span>
			<button
				type="button"
				onClick={onRetry}
				className={`rounded-full px-2 py-1 font-medium text-primary-600 text-sm hover:bg-primary-100 ${FOCUS_RING}`}
			>
				Retry
			</button>
		</div>
	);
}

export function StartsInNote() {
	return (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>Starts in</span>
			<span className="inline-flex h-9 items-center text-neutral-700 text-sm">
				Backlog (default)
			</span>
		</div>
	);
}

export function ColumnNotes({
	boardBlocked,
	columnError,
}: {
	boardBlocked: boolean;
	columnError?: string;
}) {
	return (
		<>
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
		</>
	);
}
