import type { WorkItem } from "./trackerTypes";

interface TrackerDetailBoardInfoProps {
	item: WorkItem;
	onOpenBoard: () => void;
}

/** Column and due date for an item that lives on the board. */
export default function TrackerDetailBoardInfo({
	item,
	onOpenBoard,
}: TrackerDetailBoardInfoProps) {
	return (
		<section className="mt-8 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3">
			<h2 className="font-medium text-xs text-neutral-500 uppercase tracking-[0.08em]">
				Board
			</h2>
			<dl className="mt-2 space-y-1 text-sm text-neutral-700">
				{item.columnName && (
					<div className="flex gap-2">
						<dt className="text-neutral-500">Column</dt>
						<dd>{item.columnName}</dd>
					</div>
				)}
				{item.dueDate && (
					<div className="flex gap-2">
						<dt className="text-neutral-500">Due</dt>
						<dd>{item.dueDate}</dd>
					</div>
				)}
			</dl>
			{!item.projectArchived && (
				<button
					type="button"
					onClick={onOpenBoard}
					className="mt-3 font-medium text-primary-700 text-sm hover:text-primary-800"
				>
					Open on board
				</button>
			)}
		</section>
	);
}
