/** Loading placeholder rows for the inbox list. */
export default function InboxSkeleton() {
	return (
		<div
			role="status"
			aria-label="Loading notifications"
			className="overflow-hidden rounded-xl border border-neutral-200 bg-white"
		>
			{[0, 1, 2, 3].map((i) => (
				<div
					key={i}
					className="flex items-start gap-3 border-b border-neutral-200 px-4 py-3 last:border-b-0"
				>
					<div className="h-8 w-8 shrink-0 rounded-lg bg-neutral-200" />
					<div className="flex-1 space-y-2 py-0.5">
						<div className="h-3 w-2/3 rounded bg-neutral-200" />
						<div className="h-3 w-1/3 rounded bg-neutral-100" />
					</div>
				</div>
			))}
		</div>
	);
}
