import { TriangleAlert } from "lucide-react";
import { GanttSidebarItem } from "../../shared/gantt";
import { StatusGlyph, type StatusGlyphSpec } from "../../shared/TrackerGlyphs";
import { UserAvatar } from "../../shared/UserAvatar";
import type { TimelineRow } from "./trackerTimelineModel";

function statusFor(row: TimelineRow): StatusGlyphSpec {
	switch (row.item.status.category) {
		case "completed":
			return { shape: "done", fraction: 1 };
		case "canceled":
			return { shape: "cancelled", fraction: 0 };
		case "started":
			return { shape: "progress", fraction: row.percent / 100 };
		default:
			return row.percent > 0
				? { shape: "progress", fraction: row.percent / 100 }
				: { shape: "pending", fraction: 0 };
	}
}

export function TrackerRoadmapItem({
	row,
	conflict,
	risks = [],
	toneClass,
	onOpen,
}: {
	row: TimelineRow;
	/** Why the task's start conflicts with a task it waits for. */
	conflict?: string;
	/** Other risks: outside its phase, held up by an unfinished task. */
	risks?: string[];
	toneClass: string;
	onOpen?: () => void;
}) {
	const first = row.item.assignees[0];
	const content = (
		<>
			<StatusGlyph size={16} spec={statusFor(row)} toneClass={toneClass} />
			<span
				className={`min-w-0 flex-1 truncate font-normal text-[0.8125rem] ${row.item.status.category === "completed" ? "text-neutral-600" : "text-neutral-900"}`}
			>
				{row.item.title}
			</span>
			{[...risks, ...(conflict ? [conflict] : [])].length > 0 && (
				<span
					title={[...risks, ...(conflict ? [conflict] : [])].join("; ")}
					className="shrink-0 text-error-500"
				>
					<TriangleAlert size={14} aria-hidden />
					<span className="sr-only">
						{[...risks, ...(conflict ? [conflict] : [])].join("; ")}
					</span>
				</span>
			)}
			{!row.bar && row.percent > 0 && (
				<span className="text-neutral-600 text-xs tabular-nums">
					{row.percent}%
				</span>
			)}
			{first && (
				<UserAvatar
					userId={first.id}
					name={row.assignee}
					size={20}
					title={row.assignee}
					className="ring-1 ring-white"
				/>
			)}
		</>
	);
	return (
		<GanttSidebarItem rowId={row.item.key}>
			{onOpen ? (
				<button
					type="button"
					onClick={onOpen}
					className="flex h-full w-full min-w-0 items-center gap-2 overflow-hidden px-3 text-left transition-colors duration-150 ease-out focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary-600 active:bg-neutral-100 motion-reduce:transition-none"
				>
					{content}
				</button>
			) : (
				<span className="flex h-full min-w-0 items-center gap-2 px-3">
					{content}
				</span>
			)}
			<span className="sr-only">{row.assignee}</span>
			<span className="sr-only">{row.item.status.name}</span>
		</GanttSidebarItem>
	);
}
