interface CountBadgeProps {
	count: number;
	/** Accessible name, e.g. "3 starred items". */
	label: string;
	/** Show `${max}+` above this value. */
	max?: number;
}

/** Neutral pill for a sidebar count. Renders nothing for zero. */
export function CountBadge({ count, label, max }: CountBadgeProps) {
	if (count <= 0) return null;
	return (
		<span
			aria-label={label}
			className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-neutral-700"
		>
			{max !== undefined && count > max ? `${max}+` : count}
		</span>
	);
}
