import { useGanttWindow } from "../../shared/gantt";
import BoardTimelineView from "./BoardTimelineView";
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
			<BoardTimelineView
				columns={columns}
				windowStart={controls.windowStart}
				days={controls.days}
				today={controls.today}
				onOpenCard={onOpenCard}
			/>
		</div>
	);
}
