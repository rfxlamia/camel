/** The titled lists of a preview. */
export function PreviewGroups({
	label,
	groups,
}: {
	label: string;
	groups: { title: string; rows: string[] }[];
}) {
	return (
		// Scrolls when long, so the title and the buttons stay in view.
		<section
			aria-label={label}
			tabIndex={0}
			className="mt-3 max-h-64 overflow-y-auto rounded-md focus-visible:outline-2 focus-visible:outline-focus"
		>
			{groups.map(({ title, rows }) => (
				<div key={title} className="mt-3 first:mt-0">
					<p className="text-muted text-sm">{title}:</p>
					<ul aria-label={title} className="mt-1 space-y-1 text-sm">
						{rows.map((row) => (
							<li key={row} className="break-words">
								{row}
							</li>
						))}
					</ul>
				</div>
			))}
		</section>
	);
}
