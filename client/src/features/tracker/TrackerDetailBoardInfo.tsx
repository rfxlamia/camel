import type { WorkItem } from "./trackerTypes";

interface TrackerDetailBoardInfoProps {
	item: WorkItem;
	onOpenBoard: () => void;
}

/** Column and shortcut for an item that lives on the board. */
export default function TrackerDetailBoardInfo({
	item,
	onOpenBoard,
}: TrackerDetailBoardInfoProps) {
	return (
		<section
			aria-label="Board"
			className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs"
		>
			{item.columnName && (
				<span className="text-muted wrap-anywhere">
					Column · {item.columnName}
				</span>
			)}
			{!item.projectArchived && (
				<button
					type="button"
					onClick={onOpenBoard}
					className="cursor-pointer font-semibold text-link text-xs hover:text-primary-800"
				>
					Open on board
				</button>
			)}
		</section>
	);
}
