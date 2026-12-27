import {
	type Announcements,
	type CollisionDetection,
	closestCorners,
	DndContext,
	type DragEndEvent,
	DragOverlay,
	KeyboardSensor,
	PointerSensor,
	pointerWithin,
	useDroppable,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	SortableContext,
	sortableKeyboardCoordinates,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { type ReactNode, useState } from "react";
import { groupName, type PlanningGroup } from "./sprintPlanning";
import type { WorkItem } from "./trackerTypes";

const GROUP = "group:";
const groupId = ({ sprint }: PlanningGroup) =>
	`${GROUP}${sprint?.id ?? "none"}`;

/** A row wins over the group around it. A drop outside every group is none. */
const collide: CollisionDetection = (args) => {
	const hits = args.pointerCoordinates
		? pointerWithin(args)
		: closestCorners(args);
	const row = hits.find(({ id }) => !String(id).startsWith(GROUP));
	if (args.pointerCoordinates) return row ? [row] : hits;
	// With the keyboard only an empty group is a target of its own.
	const target = hits.find(
		({ id, data }) =>
			!String(id).startsWith(GROUP) ||
			data?.droppableContainer.data.current?.empty,
	);
	return target ? [target] : [];
};

/** The group and, unless it was dropped on the group itself, the row. */
function findDrop(groups: PlanningGroup[], overId: string | undefined) {
	for (const group of groups) {
		if (groupId(group) === overId) return { group, over: null };
		const place = group.items.findIndex((item) => item.key === overId);
		if (place !== -1) return { group, over: group.items[place], place };
	}
	return null;
}

interface Props {
	/** Every Task that can be dragged, also those of a closed group. */
	items: WorkItem[];
	/** Where Tasks can go. */
	groups: PlanningGroup[];
	/** `over` is null for a drop on the group itself: last in it. */
	onDrop: (item: WorkItem, group: PlanningGroup, over: string | null) => void;
	children: ReactNode;
}

/** Drag and drop between and inside the groups on Planning. */
export function TrackerPlanningDrag({
	items,
	groups,
	onDrop,
	children,
}: Props) {
	const [dragged, setDragged] = useState<string | null>(null);
	const sensors = useSensors(
		useSensor(PointerSensor),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const itemOf = (key: string | null) => items.find((item) => item.key === key);
	const draggedItem = itemOf(dragged);

	const handleDragEnd = ({ active, over }: DragEndEvent) => {
		setDragged(null);
		const item = itemOf(String(active.id));
		const drop = findDrop(groups, over ? String(over.id) : undefined);
		if (!item || !drop || drop.over?.key === item.key) return;
		// On its own group itself, which shows no Tasks while it is closed.
		const sameGroup =
			(item.sprintId ?? null) === (drop.group.sprint?.id ?? null);
		if (!drop.over && sameGroup) return;
		onDrop(item, drop.group, drop.over?.key ?? null);
	};

	const announcements: Announcements = {
		onDragStart: ({ active }) => `Picked up ${active.id}.`,
		onDragOver: ({ active, over }) => {
			const drop = findDrop(groups, over ? String(over.id) : undefined);
			if (!drop) return `${active.id} is outside every group.`;
			const name = groupName(drop.group.sprint);
			return drop.over
				? `${active.id} is over ${name}, place ${drop.place + 1}.`
				: `${active.id} is over ${name}.`;
		},
		// The groups say where it went once that is stored.
		onDragEnd: ({ active }) => `Dropped ${active.id}.`,
		onDragCancel: ({ active }) => `${active.id} stays where it was.`,
	};

	return (
		<DndContext
			sensors={sensors}
			collisionDetection={collide}
			accessibility={{ announcements }}
			onDragStart={({ active }) => setDragged(String(active.id))}
			onDragEnd={handleDragEnd}
			onDragCancel={() => setDragged(null)}
		>
			{children}
			<DragOverlay dropAnimation={null}>
				{draggedItem && (
					<div className="flex w-fit max-w-xs cursor-grabbing items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-md">
						<span className="shrink-0 text-muted text-xs tabular-nums">
							{draggedItem.key}
						</span>
						<span className="truncate text-content">{draggedItem.title}</span>
					</div>
				)}
			</DragOverlay>
		</DndContext>
	);
}

/** The area of one group that takes Tasks, its header included. */
export function TrackerPlanningDropArea({
	group,
	children,
}: {
	group: PlanningGroup;
	children: ReactNode;
}) {
	const keys = group.items.map((item) => item.key);
	const { setNodeRef, active, over } = useDroppable({
		id: groupId(group),
		data: { empty: keys.length === 0 },
	});
	const target =
		active !== null &&
		over !== null &&
		!keys.includes(String(active.id)) &&
		(over.id === groupId(group) || keys.includes(String(over.id)));
	return (
		<div
			ref={setNodeRef}
			data-drop-area={group.sprint?.id ?? "none"}
			data-dragging={active ? "" : undefined}
			className={`group/drop rounded-lg ${target ? "outline-2 outline-focus" : ""}`}
		>
			<SortableContext items={keys} strategy={verticalListSortingStrategy}>
				{children}
			</SortableContext>
		</div>
	);
}
