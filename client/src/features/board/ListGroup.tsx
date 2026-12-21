import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { getTrackerPalette } from "../../shared/trackerPalette";
import type { Column } from "../../types";
import { columnTimelineTone } from "./columnTimelineTone";

export function ListGroup({
	id,
	name,
	count,
	column,
	action,
	children,
}: {
	id: number | null;
	name: string;
	count: number;
	column?: Column;
	action: ReactNode;
	children: ReactNode;
}) {
	const [expanded, setExpanded] = useState(true);
	const countId = useId();
	const tone = column && columnTimelineTone(column);
	const palette = getTrackerPalette(id);
	return (
		<section>
			<div
				className={`flex items-center gap-2 pr-3 ${tone?.bandClassName ?? palette.surface}`}
				style={tone?.bandStyle}
			>
				<h2 className="min-w-0 flex-1">
					<button
						type="button"
						aria-expanded={expanded}
						aria-describedby={countId}
						onClick={() => setExpanded(!expanded)}
						className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold focus-visible:outline-focus focus-visible:-outline-offset-2"
					>
						<ChevronDown
							size={15}
							aria-hidden
							className={expanded ? "shrink-0" : "shrink-0 -rotate-90"}
						/>
						<span
							aria-hidden
							className={`size-3 shrink-0 rounded-full ${tone?.dotClassName ?? palette.dot}`}
							style={tone?.dotStyle}
						/>
						<span className="truncate">{name}</span>
						<span
							aria-hidden
							className="rounded-full bg-white px-2 text-xs font-semibold text-neutral-700"
						>
							{count}
						</span>
					</button>
				</h2>
				<span id={countId} hidden>
					{count === 1 ? "1 task" : `${count} tasks`}
				</span>
				{action}
			</div>
			{expanded && children}
		</section>
	);
}
