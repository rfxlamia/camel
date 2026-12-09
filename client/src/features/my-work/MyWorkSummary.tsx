import { useMemo, useSyncExternalStore } from "react";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import {
	getMyWorkMutationRevision,
	subscribeToMyWorkMutations,
} from "../../shared/workItemMutations";
import { MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";
import { projectMyWorkListItems } from "./myWorkMutationReconciliation";
import { summarizeMyWork } from "./myWorkSummaryCounts";

const HERO_PILL =
	"rounded-full bg-white px-2.5 py-1 font-semibold text-primary-700 text-xs tabular-nums";

function HeroCard({
	dueThisWeek,
	dueToday,
	overdue,
}: {
	dueThisWeek: number;
	dueToday: number;
	overdue: number;
}) {
	return (
		<div className="rounded-xl bg-hero p-5 text-white shadow-glow">
			<p className="font-semibold text-sm text-white/90">Due this week</p>
			<p className="mt-1 flex items-baseline gap-1.5">
				<span
					data-testid="my-work-summary-due-week"
					className="font-extrabold text-5xl tabular-nums leading-none tracking-[-0.03em]"
				>
					{dueThisWeek}
				</span>
				<span className="font-semibold text-xl">
					{dueThisWeek === 1 ? "task" : "tasks"}
				</span>
			</p>
			{(dueToday > 0 || overdue > 0) && (
				<p className="mt-3 flex flex-wrap gap-2">
					{dueToday > 0 && (
						<span className={HERO_PILL}>{dueToday} due today</span>
					)}
					{overdue > 0 && <span className={HERO_PILL}>{overdue} overdue</span>}
				</p>
			)}
		</div>
	);
}

function StatCard({
	label,
	value,
	testId,
	tile,
	style,
}: {
	label: string;
	value: number;
	testId: string;
	tile: string;
	style: (typeof MY_WORK_GROUP_STYLE)[keyof typeof MY_WORK_GROUP_STYLE];
}) {
	const Icon = style.icon;
	return (
		<div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
			<span
				className={`flex h-9 w-9 items-center justify-center rounded-md ${tile} ${style.iconTone}`}
			>
				<Icon size={18} strokeWidth={2.2} aria-hidden />
			</span>
			<p className="mt-3 font-medium text-neutral-600 text-sm">{label}</p>
			<p className="mt-0.5 flex items-baseline gap-1">
				<span
					data-testid={testId}
					className="font-bold text-2xl text-ink tabular-nums"
				>
					{value}
				</span>
				<span className="font-medium text-neutral-600 text-sm">
					{value === 1 ? "task" : "tasks"}
				</span>
			</p>
		</div>
	);
}

/** Active-scope overview: one hero card plus two quiet stat cards. */
export default function MyWorkSummary({ items }: { items: MyWorkItem[] }) {
	const revision = useSyncExternalStore(
		subscribeToMyWorkMutations,
		getMyWorkMutationRevision,
		() => 0,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision invalidates the mutation projection.
	const counts = useMemo(
		() => summarizeMyWork(projectMyWorkListItems(items, "active")),
		[items, revision],
	);
	return (
		<section
			aria-label="Summary"
			className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[1.35fr_1fr_1fr]"
		>
			<HeroCard
				dueThisWeek={counts.dueThisWeek}
				dueToday={counts.dueToday}
				overdue={counts.overdue}
			/>
			<StatCard
				label="In progress"
				value={counts.inProgress}
				testId="my-work-summary-in-progress"
				tile="bg-cat-butter-200"
				style={MY_WORK_GROUP_STYLE.started}
			/>
			<StatCard
				label="Not started"
				value={counts.notStarted}
				testId="my-work-summary-not-started"
				tile="bg-cat-lavender-200"
				style={MY_WORK_GROUP_STYLE.backlog}
			/>
		</section>
	);
}
