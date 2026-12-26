import { EllipsisVertical } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
	type PlanningChoice,
	TrackerPlanningMenu,
} from "./TrackerPlanningMenu";

/** The button of a row's or a sprint's menu on Planning. */
export function PlanningMenuButton({
	label,
	choices,
	taskKey,
	onLost,
}: {
	label: string;
	choices: PlanningChoice[];
	/** Lets the group find a Task's button again after a move. */
	taskKey?: string;
	/** The button went away under its open menu, and focus with it. */
	onLost?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const lostRef = useRef<(() => void) | null>(null);
	useEffect(() => {
		lostRef.current = open && onLost ? onLost : null;
	});
	useEffect(() => () => lostRef.current?.(), []);

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				data-planning-task={taskKey}
				aria-label={label}
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((was) => !was)}
				className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
			>
				<EllipsisVertical size={16} aria-hidden />
			</button>
			{open && (
				<TrackerPlanningMenu
					label={label}
					anchorRef={buttonRef}
					choices={choices.map(({ onChoose, ...choice }) => ({
						...choice,
						onChoose: () => {
							setOpen(false);
							// First, so a dialog gives the focus back to it.
							buttonRef.current?.focus();
							onChoose();
						},
					}))}
					onClose={() => setOpen(false)}
				/>
			)}
		</>
	);
}
