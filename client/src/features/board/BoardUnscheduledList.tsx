import { useId } from "react";
import type { TimelineTask } from "./boardTimelineModel";

/** Cards with no dates, below the timeline; each opens its card. */
export default function BoardUnscheduledList({
	cards,
	onOpenCard,
}: {
	cards: readonly TimelineTask[];
	onOpenCard: (card: TimelineTask) => void;
}) {
	const headingId = useId();
	if (cards.length === 0) return null;
	return (
		<section aria-labelledby={headingId} className="mt-4">
			<h3
				id={headingId}
				className="mb-2 font-semibold text-neutral-600 text-xs uppercase tracking-wide"
			>
				Unscheduled
			</h3>
			<ul className="m-0 flex list-none flex-wrap gap-2 p-0">
				{cards.map((card) => (
					<li key={card.id}>
						<button
							type="button"
							onClick={() => onOpenCard(card)}
							className="inline-flex items-center rounded-full border border-neutral-300 border-dashed bg-white px-3 py-1 font-medium text-neutral-800 text-xs transition-colors duration-150 ease-out hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 active:bg-neutral-100 motion-reduce:transition-none any-pointer-coarse:min-h-11"
						>
							{card.title}
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
