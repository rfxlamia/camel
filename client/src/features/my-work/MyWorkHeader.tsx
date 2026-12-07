import { ListChecks, Plus, RefreshCw } from "lucide-react";
import { buttonGhostClass, buttonPrimaryClass } from "../../shared/atomClasses";
import PageHeader from "../../shared/PageHeader";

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
		<PageHeader
			icon={ListChecks}
			title="My Work"
			subtitle="Assigned to you."
			actions={
				<div className="flex shrink-0 items-center gap-2">
					<button
						type="button"
						onClick={onNewTask}
						disabled={newTaskDisabled}
						aria-describedby={newTaskDisabled ? NEW_TASK_HINT_ID : undefined}
						className={buttonPrimaryClass}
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
						className={buttonGhostClass}
						aria-label="Refresh My Work"
					>
						<RefreshCw
							size={14}
							className={
								loading ? "animate-spin motion-reduce:animate-none" : ""
							}
							aria-hidden
						/>
						{loading ? "Refreshing…" : "Refresh"}
					</button>
				</div>
			}
		/>
	);
}
