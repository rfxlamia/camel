import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { EllipsisVertical, GripVertical } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { EstimateNote } from "./EstimateNote";
import {
	type PlanningChoice,
	TrackerPlanningMenu,
} from "./TrackerPlanningMenu";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";

interface Props {
	item: WorkItem;
	phaseName: string;
	statuses: TrackerVocabulary[];
	showEstimate: boolean;
	choices: PlanningChoice[];
	/** The row went away under its open menu, and focus with it. */
	onMenuLost: () => void;
}

/** One Task in a group on Planning. */
export function TrackerPlanningRow({
	item,
	phaseName,
	statuses,
	showEstimate,
	choices,
	onMenuLost,
}: Props) {
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
		activeIndex,
	} = useSortable({ id: item.key });
	const [open, setOpen] = useState(false);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const lostRef = useRef<(() => void) | null>(null);
	useEffect(() => {
		lostRef.current = open ? onMenuLost : null;
	});
	useEffect(() => () => lostRef.current?.(), []);

	return (
		<li
			ref={setNodeRef}
			data-sortable-key={item.key}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			// A line shows where a Task from another group would go.
			className={`relative flex items-center gap-1 ${isDragging ? "opacity-50" : ""} ${isOver && activeIndex === -1 ? "before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:rounded-full before:bg-focus" : ""}`}
		>
			<button
				type="button"
				ref={setActivatorNodeRef}
				aria-label={`Reorder ${item.key}`}
				{...attributes}
				{...listeners}
				className="inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus active:cursor-grabbing any-pointer-coarse:size-11"
			>
				<GripVertical size={14} aria-hidden />
			</button>
			<Link
				to={`/tracker/${item.key}`}
				className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-2 py-2 text-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11"
			>
				<span className="flex min-w-0 grow basis-full items-center gap-x-3 sm:basis-0">
					<span className="shrink-0 text-muted text-xs tabular-nums">
						{item.key}
					</span>
					<span className="min-w-0 text-content wrap-anywhere">
						{item.title}
					</span>
				</span>
				{showEstimate && <EstimateNote item={item} />}
				<span className="text-muted text-xs">{phaseName}</span>
				<span className="inline-flex w-28 items-center gap-1.5 text-muted text-xs">
					<StatusGlyph spec={statusGlyphSpec(statuses, item.status.id)} />
					{item.status.name}
				</span>
			</Link>
			{choices.length > 0 && (
				<button
					ref={buttonRef}
					type="button"
					data-planning-task={item.key}
					aria-label={`Move ${item.key}`}
					aria-haspopup="menu"
					aria-expanded={open}
					onClick={() => setOpen((was) => !was)}
					className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
				>
					<EllipsisVertical size={16} aria-hidden />
				</button>
			)}
			{open && (
				<TrackerPlanningMenu
					label={`Move ${item.key}`}
					anchorRef={buttonRef}
					choices={choices.map(({ onChoose, ...choice }) => ({
						...choice,
						onChoose: () => {
							setOpen(false);
							buttonRef.current?.focus();
							onChoose();
						},
					}))}
					onClose={() => setOpen(false)}
				/>
			)}
		</li>
	);
}
