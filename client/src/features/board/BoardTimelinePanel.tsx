import { GanttWindowControls, useGanttWindow } from "../../shared/gantt";
import BoardTimelineView from "./BoardTimelineView";
import BoardUnscheduledList from "./BoardUnscheduledList";
import {
	cardDates,
	cardRescheduleChange,
	type TimelineTask,
	unscheduledCards,
} from "./boardTimelineModel";
import type { Column } from "./boardTypes";
import type { CardSaveHandler } from "./CardView";

/** The board's Timeline view: a Gantt of its cards over a two- or four-week window. */
export default function BoardTimelinePanel({
	columns,
	unplaced = [],
	onOpenCard,
	saveCard,
}: {
	columns: Column[];
	/** The tasks without a column (#490), before the first column's cards. */
	unplaced?: readonly TimelineTask[];
	onOpenCard: (card: TimelineTask) => void;
	/** The board save path; it reports conflicts and server errors itself. */
	saveCard: CardSaveHandler;
}) {
	const controls = useGanttWindow();
	return (
		<div data-testid="board-timeline" className="w-full min-w-0">
			<div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 pb-3">
				<GanttWindowControls controls={controls} />
			</div>
			<BoardTimelineView
				columns={columns}
				unplaced={unplaced}
				windowStart={controls.windowStart}
				days={controls.days}
				today={controls.today}
				onOpenCard={onOpenCard}
				onReschedule={(card, mode, days) => {
					const change = cardRescheduleChange(card, mode, days);
					if (change)
						void saveCard(card.id, { ...change, version: card.version });
				}}
			/>
			<BoardUnscheduledList
				cards={[
					...unplaced.filter((task) => cardDates(task) === null),
					...unscheduledCards(columns),
				]}
				onOpenCard={onOpenCard}
			/>
		</div>
	);
}
