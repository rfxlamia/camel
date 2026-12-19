import { Play } from "lucide-react";
import { useEffect, useState } from "react";
import type { FocusSession } from "../../types";
import { computeDisplaySeconds, formatDurationParts } from "./focusDuration";

export type FocusTimerProps = {
	session: FocusSession;
	onStart: () => void;
	onPause: () => void;
	onResume: () => void;
	onFinish: () => void;
	pending?: boolean;
};

// Only the secondary button keeps a press scale; disabled buttons never
// match :active, so it needs no guard. The primary lifts on hover instead.
const buttonBase =
	"inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed";

const primaryButtonClass = `${buttonBase} min-w-36 min-h-12 gap-2 bg-ink text-white hover:bg-neutral-900 font-semibold rounded-full shadow-sm transition-[background-color,box-shadow,translate] hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0`;

const secondaryButtonClass = `${buttonBase} border border-neutral-300 bg-neutral-100 font-medium text-primary-700 transition-[background-color,border-color,color,box-shadow,transform] active:scale-[0.97] hover:bg-neutral-200 disabled:border-neutral-200 disabled:bg-neutral-100 disabled:text-neutral-400`;

const STATE_LABEL: Record<FocusSession["state"], string> = {
	ready: "Ready when you are",
	running: "Focusing",
	paused: "Paused",
	finished: "Done",
};

const ticks = Array.from({ length: 60 }, (_, second) => {
	const major = second % 5 === 0;
	const angle = second * 6;
	return (
		<path
			key={angle}
			transform={`rotate(${angle} 180 180)`}
			d={major ? "M180 15v15" : "M180 18v7"}
			strokeLinecap="round"
			strokeWidth={major ? 3 : 2}
			className={major ? "stroke-primary-500" : "stroke-primary-300"}
		/>
	);
});

export default function FocusTimer({
	session,
	onStart,
	onPause,
	onResume,
	onFinish,
	pending = false,
}: FocusTimerProps) {
	const [, setTick] = useState(0);

	useEffect(() => {
		if (session.state !== "running") return;
		const id = window.setInterval(() => {
			setTick((t) => t + 1);
		}, 1000);
		return () => {
			window.clearInterval(id);
		};
	}, [session.state]);

	const displaySeconds = computeDisplaySeconds(
		session.accumulatedSeconds,
		session.state,
		session.runningSince,
	);
	const { major, seconds } = formatDurationParts(displaySeconds);
	const paused = session.state === "paused";

	return (
		<div className="flex flex-col items-center gap-6">
			<div className="relative flex aspect-square w-full max-w-[clamp(16rem,44dvh,24rem)] flex-col items-center justify-center rounded-full bg-white shadow-md [container-type:inline-size]">
				<svg
					aria-hidden="true"
					viewBox="0 0 360 360"
					className="absolute inset-0 size-full"
				>
					{ticks}
					<g
						transform={`rotate(${(Math.floor(displaySeconds) % 60) * 6} 180 180)`}
					>
						<circle
							cx="180"
							cy="22"
							r="8"
							className="fill-primary-600 stroke-white"
							strokeWidth="3"
						/>
					</g>
				</svg>
				{/* Minutes large, seconds small — a session counts up with no target,
			    so the seconds are precision rather than pressure. */}
				<p
					role="timer"
					aria-label={STATE_LABEL[session.state]}
					data-testid="focus-duration"
					className={`flex items-baseline font-sans leading-none tabular-nums transition-colors duration-300 ease-out ${paused ? "text-neutral-500" : "text-primary-900"}`}
				>
					<span
						className="tracking-[-0.055em]"
						style={{ fontSize: `${Math.min(30, 62 / major.length)}cqw` }}
					>
						{major}
					</span>
					<span className="text-[12cqw] tracking-tight text-primary-700">
						{seconds}
					</span>
				</p>
			</div>

			<div className="flex flex-wrap items-center justify-center gap-3">
				{session.state === "ready" ? (
					<button
						type="button"
						className={primaryButtonClass}
						disabled={pending}
						onClick={onStart}
					>
						<Play size={16} fill="currentColor" aria-hidden />
						Start
					</button>
				) : null}
				{/* Running has no primary button on purpose: the intended action is
				    to keep working, not to press anything. */}
				{session.state === "running" ? (
					<>
						<button
							type="button"
							className={secondaryButtonClass}
							disabled={pending}
							onClick={onPause}
						>
							Pause
						</button>
						<button
							type="button"
							className={secondaryButtonClass}
							disabled={pending}
							onClick={onFinish}
						>
							Finish focus
						</button>
					</>
				) : null}
				{session.state === "paused" ? (
					<>
						<button
							type="button"
							className={primaryButtonClass}
							disabled={pending}
							onClick={onResume}
						>
							Resume
						</button>
						<button
							type="button"
							className={secondaryButtonClass}
							disabled={pending}
							onClick={onFinish}
						>
							Finish focus
						</button>
					</>
				) : null}
			</div>
		</div>
	);
}
