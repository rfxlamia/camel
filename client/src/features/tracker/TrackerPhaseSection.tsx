import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	SortableContext,
	sortableKeyboardCoordinates,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import { getTrackerPalette } from "../../shared/trackerPalette";
import {
	isPhaseOverdue,
	isTaskOverdue,
	rollup,
	sectionBounds,
} from "../../shared/trackerRollup";
import type { TrackerPhase, TrackerVocabulary, WorkItem } from "../../types";
import { TrackerHealthPill } from "./TrackerHealthPill";
import {
	SortableTrackerRow,
	StaticTrackerRow,
} from "./TrackerPhaseSectionRows";
import TrackerProgressBar from "./TrackerProgressBar";

interface Props {
	phase: TrackerPhase | null;
	label: string;
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	collapsed: boolean;
	onToggle: () => void;
	onStatusChange?: (item: WorkItem, statusId: number) => void;
	onRename?: () => void;
	onDelete?: () => void;
	onAddTask?: () => void;
	onReorder?: (oldIndex: number, newIndex: number, itemKey: string) => void;
	children?: ReactNode;
}

const phaseActionClass =
	"flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-700 opacity-0 transition-colors any-pointer-coarse:size-11 any-pointer-coarse:opacity-100 hover:bg-white hover:text-neutral-900 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 group-hover/head:opacity-100 motion-reduce:transition-none";

function formatDateRange(
	startDate: string | null,
	endDate: string | null,
): string | null {
	if (startDate && endDate) {
		return `${formatDueDate(startDate)} – ${formatDueDate(endDate)}`;
	}
	if (startDate) return formatDueDate(startDate);
	if (endDate) return formatDueDate(endDate);
	return null;
}

export default function TrackerPhaseSection({
	phase,
	label,
	items,
	statuses,
	priorities,
	collapsed,
	onToggle,
	onStatusChange,
	onRename,
	onDelete,
	onAddTask,
	onReorder,
	children,
}: Props) {
	const sensors = useSensors(
		useSensor(PointerSensor),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	const rollupResult = rollup(items);
	const palette = getTrackerPalette(phase?.id ?? null);
	const bounds = sectionBounds(phase, items);
	const sectionKey = phase ? String(phase.id) : "no-phase";
	const dateRange = formatDateRange(bounds.startDate, bounds.endDate);
	const overdue = phase
		? isPhaseOverdue(phase, items)
		: items.some(isTaskOverdue);
	const subtitle = phase?.subtitle?.trim() ?? "";
	const sortableItems = items.filter((item) => item.source !== "board");
	const sortableIds = sortableItems.map((item) => item.key);

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;
		if (!over || active.id === over.id || !onReorder) return;

		const activeItem = items.find((item) => item.key === active.id);
		const overItem = items.find((item) => item.key === over.id);
		if (
			!activeItem ||
			!overItem ||
			activeItem.source === "board" ||
			overItem.source === "board"
		) {
			return;
		}

		const oldIndex = sortableItems.findIndex((item) => item.key === active.id);
		const newIndex = sortableItems.findIndex((item) => item.key === over.id);
		if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;
		onReorder(oldIndex, newIndex, String(active.id));
	};

	return (
		<section
			data-testid={`phase-${label}`}
			className={`mx-4 my-3 rounded-lg border border-neutral-200 shadow-sm md:mx-6 ${palette.surface}`}
		>
			<div className="group/head flex min-h-9 flex-wrap items-center gap-2 px-3 py-2 md:px-4">
				<button
					type="button"
					aria-expanded={!collapsed}
					data-testid={`toggle-phase-${sectionKey}`}
					onClick={onToggle}
					className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					<ChevronRight
						size={13}
						className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${palette.ink} ${
							collapsed ? "" : "rotate-90"
						}`}
						aria-hidden
					/>
					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
							<span className="truncate font-bold text-ink text-sm">
								{label}
							</span>
							<TrackerHealthPill overdue={overdue} />
						</div>
						{subtitle && (
							<p className="truncate text-neutral-700 text-sm">{subtitle}</p>
						)}
					</div>
				</button>
				<div className="order-last flex w-full min-w-0 items-center gap-2 md:order-none md:w-auto">
					<div className="min-w-0 flex-1 md:w-32 md:flex-none">
						<TrackerProgressBar
							rollup={rollupResult}
							accentClassName={palette.ink}
						/>
					</div>
					{dateRange && (
						<span className="shrink-0 text-neutral-700 text-xs">
							{dateRange}
						</span>
					)}
				</div>
				{phase && onRename && (
					<button
						type="button"
						aria-label={`Rename phase ${label}`}
						onClick={onRename}
						className={phaseActionClass}
					>
						<Pencil size={13} aria-hidden />
					</button>
				)}
				{phase && onDelete && (
					<button
						type="button"
						aria-label={`Delete phase ${label}`}
						onClick={onDelete}
						className={phaseActionClass}
					>
						<Trash2 size={13} aria-hidden />
					</button>
				)}
				{onAddTask && (
					<button
						type="button"
						aria-label={`Add task to ${label}`}
						onClick={onAddTask}
						className={phaseActionClass}
					>
						<Plus size={14} aria-hidden />
					</button>
				)}
			</div>
			{children}
			{!collapsed && items.length > 0 && (
				<DndContext
					sensors={sensors}
					collisionDetection={closestCenter}
					onDragEnd={handleDragEnd}
				>
					<SortableContext
						items={sortableIds}
						strategy={verticalListSortingStrategy}
					>
						<div className="flex flex-col gap-1 px-1.5 pb-1.5">
							{items.map((item) =>
								item.source === "board" ? (
									<StaticTrackerRow
										key={item.key}
										item={item}
										statuses={statuses}
										priorities={priorities}
										onStatusChange={onStatusChange}
									/>
								) : (
									<SortableTrackerRow
										key={item.key}
										item={item}
										statuses={statuses}
										priorities={priorities}
										onStatusChange={onStatusChange}
									/>
								),
							)}
						</div>
					</SortableContext>
				</DndContext>
			)}
		</section>
	);
}
