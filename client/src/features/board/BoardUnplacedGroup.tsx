import { useDroppable } from "@dnd-kit/core";
import { useId } from "react";
import { Link } from "react-router";
import { SubtaskProgress } from "../../shared/SubtaskProgress";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import type { WorkItem } from "../../types";
import { UNPLACED_DROP_ID } from "./boardPageUtils";

/**
 * The tasks that have no column, before the first column: a project's (#480) or
 * the whole workspace's (#490). Read only: each task opens, none can be dragged. It registers as a droppable so a
 * card let go over it goes back instead of into the nearest column.
 */
export function BoardUnplacedGroup({ items }: { items: readonly WorkItem[] }) {
	const headingId = useId();
	const taskLink = useTaskLink();
	const { status } = useTaskMetadataCatalogs();
	const statuses = status.status === "ready" ? status.items : [];
	const { setNodeRef } = useDroppable({ id: UNPLACED_DROP_ID });
	if (items.length === 0) return null;
	return (
		<div className="flex max-h-full shrink-0 flex-col">
			<section
				ref={setNodeRef}
				aria-labelledby={headingId}
				className="w-72 overflow-y-auto overscroll-y-contain rounded-lg border border-neutral-300 border-dashed bg-neutral-50 scrollbar-none"
			>
				<header className="sticky top-0 bg-inherit px-3.5 pt-3.5 pb-2">
					<div className="flex items-center gap-2">
						<h2
							id={headingId}
							className="truncate font-bold text-[15px] text-ink"
						>
							Unplaced
						</h2>
						<span className="shrink-0 rounded-full bg-white px-2 py-0.5 font-semibold text-neutral-700 text-xs tabular-nums">
							{items.length}
						</span>
					</div>
					<p className="mt-1 text-neutral-700 text-xs leading-snug">
						Tasks without a column.
					</p>
				</header>
				<ul className="m-0 flex list-none flex-col gap-2 px-2.5 pb-2.5">
					{items.map((item) => (
						<li key={item.id}>
							<Link
								{...taskLink(taskPath(item.key))}
								draggable={false}
								className="block rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 shadow-md transition-[border-color,box-shadow] duration-150 hover:border-neutral-300 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none"
							>
								<div className="text-neutral-600 text-xs">{item.key}</div>
								<div className="mt-0.5 break-words font-semibold text-ink text-sm">
									{item.title}
								</div>
								<div className="mt-1.5 flex items-center gap-1.5 text-neutral-700 text-xs">
									<StatusGlyph
										size={12}
										spec={statusGlyphSpec(statuses, item.status.id)}
									/>
									{item.status.name}
									<SubtaskProgress counts={item.subtasks} />
								</div>
							</Link>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
