import heroBusy from "./assets/hero-busy.webp";
import heroCaughtUp from "./assets/hero-caught-up.webp";
import heroOnTrack from "./assets/hero-on-track.webp";
import type { MyWorkHeroTier } from "./myWorkSummaryCopy";
import { heroCopy } from "./myWorkSummaryCopy";
import type { MyWorkSummaryCounts } from "./myWorkSummaryCounts";

const HERO_PILL =
	"rounded-full bg-white px-2.5 py-1 font-semibold text-primary-700 text-xs tabular-nums";

const HERO_ILLUSTRATION: Record<MyWorkHeroTier, string> = {
	"caught-up": heroCaughtUp,
	"on-track": heroOnTrack,
	busy: heroBusy,
};

export function HeroCard({ counts }: { counts: MyWorkSummaryCounts }) {
	const { dueThisWeek, dueToday, overdue } = counts;
	const copy = heroCopy(counts);
	return (
		<div
			data-testid="my-work-summary-hero"
			className="flex items-center gap-4 rounded-xl bg-hero p-5 text-white shadow-glow"
		>
			<div className="min-w-0 flex-1">
				<p className="font-semibold text-sm text-white">Due this week</p>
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
				<p className="mt-3 font-bold text-lg text-white leading-snug">
					{copy.title}
				</p>
				<p className="mt-0.5 text-sm text-white">{copy.body}</p>
				{(dueToday > 0 || overdue > 0) && (
					<p className="mt-3 flex flex-wrap gap-2">
						{dueToday > 0 && (
							<span className={HERO_PILL}>{dueToday} due today</span>
						)}
						{overdue > 0 && (
							<span className={HERO_PILL}>{overdue} overdue</span>
						)}
					</p>
				)}
			</div>
			{/* Beside the text only where the hero column is wide enough. */}
			<img
				src={HERO_ILLUSTRATION[copy.tier]}
				alt=""
				width={112}
				height={112}
				draggable={false}
				className="block h-24 w-24 shrink-0 select-none md:hidden xl:block xl:h-28 xl:w-28"
			/>
		</div>
	);
}

export function StatCard({
	label,
	value,
	testId,
	illustration,
	note,
}: {
	label: string;
	value: number;
	testId: string;
	illustration: string;
	note: string;
}) {
	return (
		// Image beside the text on mobile and xl+; on top at md–lg, where the
		// stat column (~200px) is too narrow to share a row (as the hero image).
		<div
			data-testid={`my-work-summary-card-${testId.replace("my-work-summary-", "")}`}
			className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-white p-5 shadow-sm md:flex-col-reverse md:items-start xl:flex-row xl:items-center xl:gap-4"
		>
			<div className="min-w-0 flex-1">
				<p className="font-medium text-neutral-600 text-sm">{label}</p>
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
				<p className="mt-1 text-neutral-600 text-xs">{note}</p>
			</div>
			{/* 160px source: 80px is the largest size that stays sharp at 2x. */}
			<img
				src={illustration}
				alt=""
				width={80}
				height={80}
				draggable={false}
				className="h-16 w-16 shrink-0 select-none md:h-14 md:w-14 xl:h-20 xl:w-20"
			/>
		</div>
	);
}
