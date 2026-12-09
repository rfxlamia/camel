import heroBusy from "./assets/hero-busy.webp";
import heroCaughtUp from "./assets/hero-caught-up.webp";
import heroOnTrack from "./assets/hero-on-track.webp";
import { MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";
import type { MyWorkStatusGroup } from "./myWorkStatus";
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
	group,
	illustration,
	copy,
}: {
	label: string;
	value: number;
	testId: string;
	/** Status group whose tray tint and `-700` tone the card shares. */
	group: MyWorkStatusGroup;
	illustration: string;
	copy: { title: string; body: string };
}) {
	const style = MY_WORK_GROUP_STYLE[group];
	return (
		<div
			data-testid={`my-work-summary-card-${testId.replace("my-work-summary-", "")}`}
			className={`relative overflow-hidden rounded-lg p-5 ${style.tray}`}
		>
			<div className="relative z-10">
				<p className="font-semibold text-base text-neutral-700">{label}</p>
				<p className="mt-1 flex items-baseline gap-1.5">
					<span
						data-testid={testId}
						className="font-extrabold text-5xl text-ink tabular-nums leading-none tracking-[-0.03em]"
					>
						{value}
					</span>
					<span className="font-semibold text-neutral-700 text-xl">
						{value === 1 ? "task" : "tasks"}
					</span>
				</p>
				<p className={`mt-3 font-bold text-lg leading-snug ${style.iconTone}`}>
					{copy.title}
				</p>
				<p className="mt-0.5 text-neutral-700 text-sm">{copy.body}</p>
			</div>
			{/* Background art: cropped into the corner, behind the text. */}
			<img
				src={illustration}
				alt=""
				width={160}
				height={160}
				draggable={false}
				className="pointer-events-none absolute -right-8 -bottom-8 h-36 w-36 select-none md:h-24 md:w-24 xl:h-40 xl:w-40"
			/>
		</div>
	);
}
