import {
	type ClientRect,
	type Collision,
	type CollisionDetection,
	closestCorners,
	pointerWithin,
} from "@dnd-kit/core";
import {
	columnIdFrom,
	STATUS_GROUP_PREFIX,
	UNPLACED_DROP_ID,
} from "./boardPageUtils";

type Args = Parameters<CollisionDetection>[0];

/**
 * Board drag collision detection (issue #287).
 *
 * Plain `closestCorners` flickers between adjacent columns: each time
 * `onDragOver` moves the card into the other column, both columns' cards
 * reflow, dnd-kit runs collision detection again without the pointer moving,
 * and with uneven card heights the nearest corners can belong to the first
 * column again, so the card moves back, and so on.
 *
 * Here the pointer's x picks the column. Columns don't move sideways when cards
 * reflow, so the choice can't flip back. With the pointer in the gap next to
 * the card's column the card stays there; outside every column it goes to the
 * nearest one. Inside the chosen column, `closestCorners` picks the card as
 * before. Over the Board's Unplaced group (#480), which comes first, or
 * anywhere left of it, nothing is hit, so the card goes back: a task cannot
 * lose its column by dragging. Keyboard drags (no pointer) keep plain `closestCorners`.
 */
export function boardCollisionDetection(
	args: Args,
	activeColumnId: number | undefined,
): Collision[] {
	const { pointerCoordinates, droppableRects } = args;
	// A status group takes no drop, so no keyboard drag may name it either.
	const droppableContainers = args.droppableContainers.filter(
		(c) => !String(c.id).startsWith(STATUS_GROUP_PREFIX),
	);
	const columns = droppableContainers.flatMap((container) => {
		const id = columnIdFrom(container.id);
		const rect = droppableRects.get(container.id);
		return id !== null && rect ? [{ id, container, rect }] : [];
	});
	const trash = pointerWithin({
		...args,
		droppableContainers: droppableContainers.filter((c) => c.id === "trash"),
	});
	const collisionWith = (column: (typeof columns)[number]) => [
		{
			id: column.container.id,
			data: { droppableContainer: column.container, value: 0 },
		},
	];
	// A guest card (#472) goes to the column it is over, else nowhere: the
	// nearest card could belong to another category than the one it is shown in.
	if (args.active.data?.current?.guest) {
		if (trash.length > 0) return trash;
		const rect = args.collisionRect;
		const x = pointerCoordinates?.x ?? rect.left + rect.width / 2;
		const over = columns.find(
			(col) => col.rect.left <= x && x <= col.rect.right,
		);
		return over ? collisionWith(over) : [];
	}

	if (!pointerCoordinates || columns.length === 0) {
		// The trash is a full-width strip over the header; keyboard drags
		// (no pointer) must never land on it, or Up + Enter deletes the card.
		return closestCorners({
			...args,
			droppableContainers: droppableContainers.filter(
				(c) => c.id !== "trash" && c.id !== UNPLACED_DROP_ID,
			),
		});
	}

	if (trash.length > 0) return trash;

	const x = pointerCoordinates.x;
	const unplaced = droppableRects.get(UNPLACED_DROP_ID);
	if (unplaced && x <= unplaced.right) return [];
	// Status groups (#472) stand right of the columns; by x, so that a release
	// below one does not fall through to the nearest column.
	const overGroup = args.droppableContainers.some((container) => {
		const rect =
			String(container.id).startsWith(STATUS_GROUP_PREFIX) &&
			droppableRects.get(container.id);
		return rect && rect.left <= x && x <= rect.right;
	});
	if (overGroup) return [];

	const distance = (rect: ClientRect) =>
		x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
	const nearestOf = (list: typeof columns) =>
		list.reduce((best, col) =>
			distance(col.rect) < distance(best.rect) ? col : best,
		);
	let target = nearestOf(columns);
	const current = columns.find((col) => col.id === activeColumnId);
	if (current && distance(target.rect) > 0) {
		// Pointer outside every column: stay put if no column sits between the
		// pointer and the card's column.
		const leftOfPointer = (rect: ClientRect) => rect.right < x;
		const sameSide = columns.filter(
			(col) => leftOfPointer(col.rect) === leftOfPointer(current.rect),
		);
		if (nearestOf(sameSide) === current) target = current;
	}

	const centerInTarget = (rect: ClientRect) => {
		const center = rect.left + rect.width / 2;
		return center >= target.rect.left && center <= target.rect.right;
	};
	const collisions = closestCorners({
		...args,
		droppableContainers: droppableContainers.filter((container) => {
			if (container.id === target.container.id) return true;
			if (!String(container.id).startsWith("card-")) return false;
			const rect = droppableRects.get(container.id);
			return rect !== undefined && centerInTarget(rect);
		}),
	});
	return collisions.length > 0 ? collisions : collisionWith(target);
}
