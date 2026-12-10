import type { MyWorkSummaryCounts } from "./myWorkSummaryCounts";

/** Open deadlines (due this week plus overdue) at which the week reads busy. */
export const MY_WORK_BUSY_THRESHOLD = 6;

export type MyWorkHeroTier = "caught-up" | "on-track" | "busy";

export interface MyWorkHeroCopy {
	tier: MyWorkHeroTier;
	title: string;
	body: string;
}

/**
 * Hero microcopy. The hero number excludes overdue work, but the tier counts
 * it: three late tasks with nothing due this week is not "caught up".
 */
export function heroCopy(counts: MyWorkSummaryCounts): MyWorkHeroCopy {
	const open = counts.dueThisWeek + counts.overdue;
	if (open === 0) {
		return {
			tier: "caught-up",
			title: "All caught up!",
			body: "Nothing due this week. Enjoy the calm.",
		};
	}
	if (open < MY_WORK_BUSY_THRESHOLD) {
		return counts.overdue > 0
			? {
					tier: "on-track",
					title: "You've got this.",
					body: "Start with what's overdue.",
				}
			: {
					tier: "on-track",
					title: "You're on track.",
					body: "One task at a time.",
				};
	}
	return {
		tier: "busy",
		title: counts.dueThisWeek === 0 ? "Lots to catch up on." : "A busy week.",
		body:
			counts.overdue > 0
				? "Start with what's overdue."
				: counts.dueToday > 0
					? "Start with what's due today."
					: "Plan the days ahead.",
	};
}

export function statCopy(
	stat: "inProgress" | "notStarted",
	value: number,
): { title: string; body: string } {
	if (stat === "inProgress") {
		return value === 0
			? { title: "A fresh start.", body: "Nothing underway yet." }
			: { title: "In motion.", body: "Keep them moving." };
	}
	return value === 0
		? { title: "All clear.", body: "Nothing waiting to start." }
		: { title: "Let's get going.", body: "Ready when you are." };
}
