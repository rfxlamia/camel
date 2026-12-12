import { GanttWindowControls, useGanttWindow } from "../../shared/gantt";
import BoardTimelineView from "./BoardTimelineView";
import BoardUnscheduledList from "./BoardUnscheduledList";
import { unscheduledCards } from "./boardTimelineModel";
import type { Card, Column } from "./boardTypes";

/** The board's Timeline view: a Gantt of its cards over a two- or four-week window. */
export default function BoardTimelinePanel({
	columns,
	onOpenCard,
}: {
	columns: Column[];
	onOpenCard: (card: Card) => void;
}) {
	const controls = useGanttWindow();
	return (
		<div data-testid="board-timeline" className="w-full min-w-0">
			<div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 pb-3">
				<GanttWindowControls controls={controls} />
			</div>
			<BoardTimelineView
				columns={columns}
				windowStart={controls.windowStart}
				days={controls.days}
				today={controls.today}
				onOpenCard={onOpenCard}
			/>
			<BoardUnscheduledList
				cards={unscheduledCards(columns)}
				onOpenCard={onOpenCard}
			/>
		</div>
	);
}
