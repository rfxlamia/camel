import { Plus, RefreshCw } from "lucide-react";
import { FOCUS_RING } from "./myWorkNewTaskStyles";

const NEW_TASK_HINT_ID = "my-work-new-task-hint";

export default function MyWorkHeader({
	loading,
	onRefresh,
	onNewTask,
	newTaskDisabled,
}: {
	loading: boolean;
	onRefresh: () => void;
	onNewTask: () => void;
	newTaskDisabled: boolean;
}) {
	return (
		<div className="flex flex-wrap items-start justify-between gap-4">
			<div className="min-w-0">
				<h1 className="text-xl font-semibold tracking-tight text-neutral-900 md:text-[25px]">
					My Work
				</h1>
				<p className="mt-1 max-w-xl text-neutral-600 text-sm">
					Assigned to you.
				</p>
			</div>
			<div className="flex shrink-0 items-center gap-2">
				<button
					type="button"
					onClick={onNewTask}
					disabled={newTaskDisabled}
					aria-describedby={newTaskDisabled ? NEW_TASK_HINT_ID : undefined}
					className={`inline-flex h-9 items-center gap-1.5 bg-ink px-3 text-sm text-white hover:bg-neutral-900 font-semibold rounded-full shadow-sm transition-[background-color,box-shadow,translate] hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed ${FOCUS_RING}`}
				>
					<Plus size={14} aria-hidden />
					New task
				</button>
				{newTaskDisabled && (
					<span id={NEW_TASK_HINT_ID} className="sr-only">
						Join or create a workspace to add tasks
					</span>
				)}
				<button
					type="button"
					onClick={onRefresh}
					disabled={loading}
					className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 font-medium text-primary-600 text-sm transition-[background-color,color,transform] motion-safe:active:scale-[0.97] motion-reduce:transition-none hover:bg-primary-100 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:text-neutral-400"
					aria-label="Refresh My Work"
				>
					<RefreshCw
						size={14}
						className={loading ? "animate-spin motion-reduce:animate-none" : ""}
						aria-hidden
					/>
					{loading ? "Refreshing…" : "Refresh"}
				</button>
			</div>
		</div>
	);
}
