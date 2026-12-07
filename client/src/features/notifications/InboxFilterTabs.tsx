/** Segmented All / Unread filter tab with a count pill. */
export default function InboxFilterTab({
	active,
	onClick,
	label,
	count,
}: {
	active: boolean;
	onClick: () => void;
	label: string;
	count: number;
}) {
	return (
		<button
			type="button"
			role="tab"
			aria-selected={active}
			onClick={onClick}
			className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
				active
					? "bg-white font-medium text-neutral-900 shadow-sm"
					: "text-neutral-600 hover:text-neutral-900"
			}`}
		>
			{label}
			<span
				className={`rounded-full px-1.5 text-xs tabular-nums ${
					active ? "bg-primary-100 text-primary-700" : "text-neutral-500"
				}`}
			>
				{count}
			</span>
		</button>
	);
}
