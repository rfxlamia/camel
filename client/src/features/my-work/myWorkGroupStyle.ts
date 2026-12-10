import { Ban, CheckCircle2, Clock3 } from "lucide-react";
import type { ComponentType } from "react";
import {
	InProgressIcon,
	MyWorkGroupIconProps,
	NotStartedIcon,
} from "./myWorkGroupIcons";
import type { MyWorkStatusGroup } from "./myWorkStatus";

/** Heading copy per status group; also the name a row's status chip hides behind. */
export const MY_WORK_GROUP_LABELS: Record<MyWorkStatusGroup, string> = {
	backlog: "Not started",
	started: "In progress",
	completed: "Done",
	canceled: "Canceled",
	other: "Other",
};

export interface MyWorkGroupStyle {
	icon: ComponentType<MyWorkGroupIconProps>;
	/** Pastel tray surface for the group (brief: category `-100` surface). */
	tray: string;
	/** Icon colour on the tray tint (brief dot rule: `-700` on `-100`). */
	iconTone: string;
}

/**
 * Category pastel per status group. Keep every class name a full literal:
 * Tailwind only generates utilities it can see verbatim in source, so never
 * build these with template strings such as `bg-cat-${tone}-100`.
 */
export const MY_WORK_GROUP_STYLE: Record<MyWorkStatusGroup, MyWorkGroupStyle> =
	{
		backlog: {
			icon: NotStartedIcon,
			tray: "bg-cat-lavender-100",
			iconTone: "text-cat-lavender-700",
		},
		started: {
			icon: InProgressIcon,
			tray: "bg-cat-butter-100",
			iconTone: "text-cat-butter-700",
		},
		completed: {
			icon: CheckCircle2,
			tray: "bg-cat-mint-100",
			iconTone: "text-cat-mint-700",
		},
		canceled: {
			icon: Ban,
			tray: "bg-cat-rose-100",
			iconTone: "text-cat-rose-700",
		},
		other: {
			icon: Clock3,
			tray: "bg-cat-sky-100",
			iconTone: "text-cat-sky-700",
		},
	};
