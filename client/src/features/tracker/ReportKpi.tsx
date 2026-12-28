import type { ReactNode } from "react";

/** One figure in the top strip: label, the number, and a line of context. */
export function Kpi({
	label,
	value,
	children,
}: {
	label: string;
	value: ReactNode;
	children?: ReactNode;
}) {
	return (
		<div className="min-w-0 @min-[54rem]/project:not-first:border-l @min-[54rem]/project:not-first:border-line @min-[54rem]/project:not-first:pl-6">
			<dt className="text-sm text-label">{label}</dt>
			<dd className="mt-0.5 text-[2rem] font-semibold leading-9 tracking-tight tabular-nums text-strong wrap-anywhere">
				{value}
			</dd>
			<dd className="mt-1.5 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-label">
				{children}
			</dd>
		</div>
	);
}

const tones = {
	good: "bg-success-100 text-success-900",
	bad: "bg-error-100 text-error-900",
	warn: "bg-warning-100 text-warning-900",
	flat: "bg-neutral-100 text-neutral-700",
} as const;

export function Chip({
	tone,
	title,
	children,
}: {
	tone: keyof typeof tones;
	title?: string;
	children: ReactNode;
}) {
	return (
		<span
			title={title}
			className={`rounded-sm px-2 py-0.5 text-sm font-semibold tabular-nums ${tones[tone]}`}
		>
			{children}
		</span>
	);
}
