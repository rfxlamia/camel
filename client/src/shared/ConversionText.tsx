import type { Conversion } from "./workItemPrompts";

const NAMES = { task: "a Task", subtask: "a Subtask", epic: "an Epic" };

export const conversionTitle = ({ item }: Conversion) =>
	`Convert ${item.key} to ${NAMES[item.to]}?`;

/** What the server says a conversion does (#556). */
export function ConversionText({ conversion }: { conversion: Conversion }) {
	return (
		<>
			<p className="mt-3 break-words text-sm">{conversion.item.title}</p>
			{/* Scrolls when long, so the title and the buttons stay in view. */}
			<section
				aria-label="What changes"
				tabIndex={0}
				className="mt-3 max-h-64 overflow-y-auto rounded-md focus-visible:outline-2 focus-visible:outline-focus"
			>
				{conversion.groups.map(({ title, rows }) => (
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
		</>
	);
}
