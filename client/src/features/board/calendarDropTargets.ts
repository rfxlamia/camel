import {
	type ClientRect,
	type CollisionDetection,
	type KeyboardCoordinateGetter,
	pointerWithin,
	rectIntersection,
} from "@dnd-kit/core";

export function parseDateDropId(id: string | number): string | null {
	const str = String(id);
	if (!str.startsWith("date-")) return null;
	return str.slice("date-".length);
}

export function isTrayDropId(id: string | number): boolean {
	return String(id) === "unscheduled-tray";
}

const arrowDirections: Record<string, readonly ["x" | "y", number]> = {
	ArrowLeft: ["x", -1],
	ArrowRight: ["x", 1],
	ArrowUp: ["y", -1],
	ArrowDown: ["y", 1],
};

function center(rect: ClientRect) {
	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export const calendarKeyboardCoordinates: KeyboardCoordinateGetter = (
	event,
	{ currentCoordinates, context },
) => {
	const direction = arrowDirections[event.code];
	if (!direction || !context.collisionRect) return;
	event.preventDefault();

	const [axis, sign] = direction;
	const crossAxis = axis === "x" ? "y" : "x";
	const origin = center(context.collisionRect);
	let closest = Infinity;
	let step: number | undefined;
	for (const { id } of context.droppableContainers.getEnabled()) {
		if (!parseDateDropId(id) && !isTrayDropId(id)) continue;
		const rect = context.droppableRects.get(id);
		if (!rect?.width || !rect.height) continue;
		const target = center(rect);
		const gap = (target[axis] - origin[axis]) * sign;
		const forwardHalf = (axis === "x" ? rect.width : rect.height) / 2;
		const crossHalf = (axis === "x" ? rect.height : rect.width) / 2;
		// Keep the same row or column, including when entering or leaving the tray.
		if (
			gap < forwardHalf ||
			gap >= closest ||
			Math.abs(target[crossAxis] - origin[crossAxis]) >= crossHalf
		)
			continue;
		closest = gap;
		step = gap * sign;
	}
	if (step !== undefined)
		return { ...currentCoordinates, [axis]: currentCoordinates[axis] + step };
};

export const calendarCollision: CollisionDetection = (args) =>
	args.pointerCoordinates
		? rectIntersection(args)
		: pointerWithin({
				...args,
				pointerCoordinates: center(args.collisionRect),
			});
