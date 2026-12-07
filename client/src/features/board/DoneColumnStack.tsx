interface Props {
	title: string;
	hiddenCount: number;
	expanded: boolean;
	onToggle: () => void;
}

export default function DoneColumnStack({
	title,
	hiddenCount,
	expanded,
	onToggle,
}: Props) {
	return (
		<>
			{!expanded && (
				<div className="pointer-events-none -mt-1 flex flex-col gap-1 px-2">
					<span
						data-testid="done-stack-edge"
						aria-hidden="true"
						className="h-1.5 rounded-lg bg-white/80"
					/>
					<span
						data-testid="done-stack-edge"
						aria-hidden="true"
						className="mx-1 h-1.5 rounded-lg bg-white/60"
					/>
				</div>
			)}
			<button
				type="button"
				aria-expanded={expanded}
				onClick={onToggle}
				className="flex h-7 items-center justify-center rounded-md px-2 text-xs font-semibold text-neutral-700 transition-colors hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			>
				{expanded ? `Stack ${title}` : `Show ${hiddenCount} more in ${title}`}
			</button>
		</>
	);
}
