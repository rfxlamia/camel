// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import {
	DndContext,
	type DragEndEvent,
	type DragMoveEvent,
	MouseSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { createContext, type ReactNode, useContext, useState } from "react";
import { useGantt } from "./GanttContext";
import { type DragMode, dragDays } from "./ganttDates";

export interface GanttDragData {
	featureId: string;
	mode: DragMode;
}

interface DragPreview extends GanttDragData {
	days: number;
}

const DragPreviewContext = createContext<DragPreview | null | undefined>(
	undefined,
);

/** Undefined outside a drag area, null inside an idle drag area. */
export function useDragPreview(): DragPreview | null | undefined {
	return useContext(DragPreviewContext);
}

// Mouse-only drags (a touch swipe scrolls the timeline); no announcements,
// since the dates are changed from the keyboard in the item's detail.
const silent = {
	onDragStart: () => undefined,
	onDragOver: () => undefined,
	onDragEnd: () => undefined,
	onDragCancel: () => undefined,
};

/**
 * The preview moves the dragged bar itself. dnd-kit measures it again when it
 * resizes or the page changes, and takes that movement off the drag, which
 * would lose days (#653). A constant leaves the pointer and the scroll.
 */
const noRect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
const measuring = { draggable: { measure: () => noRect } };

/**
 * One drag area for every bar. Bars and their edge handles are draggables
 * whose data says which feature and which part; a drop reports the whole
 * days moved.
 */
export function GanttDragArea({
	onMove,
	children,
}: {
	onMove: (featureId: string, mode: DragMode, days: number) => void;
	children: ReactNode;
}) {
	const { columnWidth } = useGantt();
	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
	);
	const [preview, setPreview] = useState<DragPreview | null>(null);

	const read = (event: DragMoveEvent | DragEndEvent): DragPreview | null => {
		const data = event.active.data.current as GanttDragData | undefined;
		if (!data) return null;
		return { ...data, days: dragDays(event.delta.x, columnWidth) };
	};

	return (
		<DndContext
			sensors={sensors}
			measuring={measuring}
			accessibility={{ announcements: silent }}
			onDragMove={(event) => setPreview(read(event))}
			onDragCancel={() => setPreview(null)}
			onDragEnd={(event) => {
				setPreview(null);
				const drop = read(event);
				if (drop && drop.days !== 0)
					onMove(drop.featureId, drop.mode, drop.days);
			}}
		>
			<DragPreviewContext.Provider value={preview}>
				{children}
			</DragPreviewContext.Provider>
		</DndContext>
	);
}
