import { CalendarRange, Plus } from "lucide-react";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";

/**
 * The Timeline of a project with no Tasks and no phases (#471). The first phase
 * comes from the toolbar's form, which stays mounted when this goes away.
 */
export function TrackerTimelineEmpty({
	canManage,
	onAddTask,
}: {
	canManage: boolean;
	onAddTask: () => void;
}) {
	return (
		<EmptyState
			icon={CalendarRange}
			title="Nothing on the timeline yet"
			description={
				canManage
					? "Add a first task, or mark out the schedule from Timeline options → Add phase."
					: "Add a first task to start the timeline."
			}
			className="px-4 py-16 md:px-6"
			action={
				<button
					type="button"
					onClick={onAddTask}
					className={`${buttonPrimaryClass} any-pointer-coarse:min-h-11`}
				>
					<Plus size={14} aria-hidden />
					Add task
				</button>
			}
		/>
	);
}
