import { EllipsisVertical } from "lucide-react";
import { useRef, useState } from "react";
import { useStartConvert } from "./convertContext";
import {
	type PlanningChoice,
	TrackerPlanningMenu,
} from "./TrackerPlanningMenu";
import type { TrackerEpic, TrackerProject } from "./trackerTypes";
import { useStartTrash } from "./trashContext";

/** Convert, Move to project and Delete of one Epic. */
export function EpicActionsMenu({
	epic,
	projects,
	onStart,
	onMove,
}: {
	epic: TrackerEpic;
	/** The projects it can move to. */
	projects: TrackerProject[];
	/** Runs `action` with the newest Epic, once the drawer could close. */
	onStart: (action: (epic: TrackerEpic) => void) => void;
	onMove: (epic: TrackerEpic, project: TrackerProject) => void;
}) {
	const buttonRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState<"actions" | "projects" | null>(null);
	const convert = useStartConvert();
	const trash = useStartTrash();
	const label = `More actions for ${epic.key}`;

	const start = (action: (epic: TrackerEpic) => void) => () => {
		setOpen(null);
		buttonRef.current?.focus();
		onStart(action);
	};
	const actions: PlanningChoice[] = [];
	if (convert) {
		actions.push({
			id: "convert",
			label: "Convert",
			onChoose: start((item) => convert({ type: "epic", item })),
		});
	}
	if (projects.length > 0) {
		actions.push({
			id: "move",
			label: "Move to project",
			onChoose: () => setOpen("projects"),
		});
	}
	if (trash) {
		actions.push({
			id: "delete",
			label: "Delete",
			onChoose: start((item) => trash({ type: "epic", item })),
		});
	}
	if (actions.length === 0) return null;

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				aria-label={label}
				aria-haspopup="menu"
				aria-expanded={open !== null}
				onClick={() => setOpen(open ? null : "actions")}
				className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
			>
				<EllipsisVertical size={16} aria-hidden />
			</button>
			{open && (
				<TrackerPlanningMenu
					// The other list takes its own place and focus.
					key={open}
					label={open === "actions" ? label : `Move ${epic.key} to`}
					anchorRef={buttonRef}
					choices={
						open === "actions"
							? actions
							: projects.map((project) => ({
									id: String(project.id),
									label: project.name,
									onChoose: start((item) => onMove(item, project)),
								}))
					}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	);
}
