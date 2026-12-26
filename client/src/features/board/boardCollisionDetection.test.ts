// @vitest-environment node
import {
	type ClientRect,
	type CollisionDetection,
	closestCorners,
	type UniqueIdentifier,
} from "@dnd-kit/core";
import { describe, expect, it } from "vitest";
import { boardCollisionDetection } from "./boardCollisionDetection";

// Issue #287: a small model of the board's droppables. Each column's `col-*`
// droppable is the card list (268px wide, 40px apart, like w-72 + gap-5 minus
// the column padding); cards stack in it with an 8px gap.
const LIST_WIDTH = 268;
const LIST_LEFT = [34, 342, 650];
const TOP = 74;
const CARD_GAP = 8;

type Layout = { columns: string[][]; heights: Record<string, number> };
type Args = Parameters<CollisionDetection>[0];

const rect = (left: number, top: number, width: number, height: number) =>
	({
		left,
		top,
		width,
		height,
		right: left + width,
		bottom: top + height,
	}) satisfies ClientRect;

function droppables(layout: Layout, skip: string[] = []) {
	const rects = new Map<UniqueIdentifier, ClientRect>();
	layout.columns.forEach((cards, i) => {
		const left = LIST_LEFT[i];
		let y = TOP;
		for (const id of cards) {
			if (!skip.includes(id)) {
				rects.set(id, rect(left, y, LIST_WIDTH, layout.heights[id]));
				y += layout.heights[id] + CARD_GAP;
			}
		}
		rects.set(
			`col-${i + 1}`,
			rect(left, TOP, LIST_WIDTH, Math.max(64, y - TOP)),
		);
	});
	return rects;
}

function args(
	layout: Layout,
	pointer: { x: number; y: number } | null,
	options: { skip?: string[]; extra?: [string, ClientRect][] } = {},
): Args {
	const droppableRects = droppables(layout, options.skip);
	for (const [id, r] of options.extra ?? []) droppableRects.set(id, r);
	const height = layout.heights["card-99"];
	const center = pointer ?? { x: LIST_LEFT[0] + LIST_WIDTH / 2, y: TOP + 40 };
	return {
		active: { id: "card-99" },
		collisionRect: rect(
			center.x - LIST_WIDTH / 2,
			center.y - height / 2,
			LIST_WIDTH,
			height,
		),
		droppableRects,
		droppableContainers: [...droppableRects.keys()].map((id) => ({ id })),
		pointerCoordinates: pointer,
	} as unknown as Args;
}

const activeColumn = (layout: Layout) =>
	layout.columns.findIndex((cards) => cards.includes("card-99")) + 1;

// Which column (1-based) a collision id belongs to in the layout.
function columnOf(layout: Layout, id: UniqueIdentifier | undefined) {
	if (id === undefined) return undefined;
	const s = String(id);
	if (s.startsWith("col-")) return Number(s.slice(4));
	return layout.columns.findIndex((cards) => cards.includes(s)) + 1;
}

// What onDragOver does: move the active card into the column it is over.
function applyMove(layout: Layout, target: number | undefined): Layout {
	const from = activeColumn(layout);
	if (target === undefined || target === from) return layout;
	return {
		...layout,
		columns: layout.columns.map((cards, i) => {
			if (i + 1 === from) return cards.filter((c) => c !== "card-99");
			if (i + 1 === target) return [...cards, "card-99"];
			return cards;
		}),
	};
}

const detect =
	(fn: CollisionDetection | typeof boardCollisionDetection) =>
	(a: Args, layout: Layout) =>
		fn === closestCorners
			? closestCorners(a)
			: boardCollisionDetection(a, activeColumn(layout));

// Random two-column layouts with uneven card heights and the pointer held
// still near the gap. Counts layouts where the card keeps changing column.
function countPingPong(
	fn: CollisionDetection | typeof boardCollisionDetection,
) {
	let seed = 1;
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	let pingPong = 0;
	for (let n = 0; n < 5000; n++) {
		const heights: Record<string, number> = {};
		const a = Array.from(
			{ length: 1 + Math.floor(random() * 5) },
			(_, i) => `card-a${i}`,
		);
		const b = Array.from(
			{ length: Math.floor(random() * 5) },
			(_, i) => `card-b${i}`,
		);
		a[Math.floor(random() * a.length)] = "card-99";
		for (const id of [...a, ...b]) heights[id] = 60 + Math.floor(random() * 80);
		const pointer = { x: 290 + random() * 70, y: TOP + random() * 500 };
		let layout: Layout = { columns: [a, b], heights };
		let changes = 0;
		for (let step = 0; step < 8; step++) {
			const before = activeColumn(layout);
			const [first] = detect(fn)(args(layout, pointer), layout);
			layout = applyMove(layout, columnOf(layout, first?.id));
			if (activeColumn(layout) !== before) changes++;
		}
		if (changes > 1) pingPong++;
	}
	return pingPong;
}

const twoColumns = (): Layout => ({
	columns: [
		["card-1", "card-99", "card-2"],
		["card-3", "card-4"],
	],
	heights: {
		"card-1": 80,
		"card-99": 80,
		"card-2": 80,
		"card-3": 80,
		"card-4": 80,
	},
});

const firstColumn = (layout: Layout, a: Args) =>
	columnOf(layout, boardCollisionDetection(a, activeColumn(layout))[0]?.id);

describe("boardCollisionDetection (#287)", () => {
	it("the model reproduces the flicker with closestCorners", () => {
		expect(countPingPong(closestCorners)).toBeGreaterThan(0);
	});

	it("a card held still near the gap never keeps switching columns", () => {
		expect(countPingPong(boardCollisionDetection)).toBe(0);
	});

	it("targets the next column once the pointer is inside it", () => {
		const layout = twoColumns();
		expect(firstColumn(layout, args(layout, { x: 400, y: 120 }))).toBe(2);
	});

	it("keeps the card in its column while the pointer is in the gap", () => {
		const inFirst = twoColumns();
		expect(firstColumn(inFirst, args(inFirst, { x: 322, y: 120 }))).toBe(1);
		const inSecond = applyMove(twoColumns(), 2);
		expect(firstColumn(inSecond, args(inSecond, { x: 322, y: 120 }))).toBe(2);
	});

	it("uses the board's column when the card is hidden in a Done stack", () => {
		const layout = applyMove(twoColumns(), 2);
		const a = args(layout, { x: 322, y: 120 }, { skip: ["card-99"] });
		expect(columnOf(layout, boardCollisionDetection(a, 2)[0]?.id)).toBe(2);
	});

	it("targets the last column when the pointer is past it", () => {
		const layout = twoColumns();
		expect(firstColumn(layout, args(layout, { x: 900, y: 120 }))).toBe(2);
	});

	it("targets the trash when the pointer is over it", () => {
		const layout = twoColumns();
		const a = args(
			layout,
			{ x: 322, y: 600 },
			{
				extra: [["trash", rect(290, 570, 64, 64)]],
			},
		);
		expect(boardCollisionDetection(a, 1)[0]?.id).toBe("trash");
	});

	it("targets the trash anywhere in the header strip", () => {
		const layout = twoColumns();
		const a = args(
			layout,
			{ x: 900, y: 40 },
			{ extra: [["trash", rect(0, 0, 1200, 108)]] },
		);
		expect(boardCollisionDetection(a, 1)[0]?.id).toBe("trash");
	});

	it("never offers the trash to keyboard drags (no pointer)", () => {
		const layout = twoColumns();
		const a = args(layout, null, {
			extra: [["trash", rect(0, 0, 1200, 108)]],
		});
		const ids = boardCollisionDetection(a, 1).map((c) => c.id);
		expect(ids.length).toBeGreaterThan(0);
		expect(ids).not.toContain("trash");
	});

	it("leaves keyboard drags (no pointer) to closestCorners", () => {
		const layout = twoColumns();
		const a = args(layout, null);
		expect(boardCollisionDetection(a, 1)).toEqual(closestCorners(a));
	});
});

// #480: a project Board's Unplaced group lists tasks without a column, left of
// the first one. Nothing can be moved into it.
describe("the Unplaced group on a project Board", () => {
	const layout: Layout = {
		columns: [["card-1"], ["card-99"], []],
		heights: { "card-1": 60, "card-99": 60 },
	};
	const extra: [string, ClientRect][] = [
		["unplaced", rect(-274, TOP, LIST_WIDTH, 200)],
	];

	it("gives a card dropped over it no target, so the card stays where it was", () => {
		// Over it, below it, and past its left edge on the page or the sidebar.
		for (const x of [-100, -300, -600])
			for (const y of [TOP + 40, TOP + 600])
				expect(
					boardCollisionDetection(args(layout, { x, y }, { extra }), 2),
				).toEqual([]);
	});

	it("leaves the columns next to it alone", () => {
		const over = boardCollisionDetection(
			args(layout, { x: LIST_LEFT[0] + 20, y: TOP + 40 }, { extra }),
			2,
		);
		expect(columnOf(layout, over[0]?.id)).toBe(1);
	});

	it("is never a keyboard drag's target", () => {
		const over = boardCollisionDetection(
			{ ...args(layout, null, { extra }), collisionRect: extra[0][1] },
			2,
		);
		expect(over.map(({ id }) => id)).not.toContain("unplaced");
	});
});

describe("guest cards and status groups (#472)", () => {
	const layout: Layout = {
		columns: [["card-1"], ["card-2", "card-3"]],
		heights: { "card-1": 80, "card-2": 80, "card-3": 80, "card-99": 80 },
	};
	const group = rect(LIST_LEFT[2], TOP, LIST_WIDTH, 100);
	const guest = (base: Args, x: number): Args => ({
		...base,
		active: { ...base.active, data: { current: { guest: true } } },
		collisionRect: rect(x, TOP + 200, LIST_WIDTH, 80),
	});
	const extra = {
		extra: [["status-group-To Do", group]] as [string, ClientRect][],
	};
	const found = (a: Args) => boardCollisionDetection(a, undefined);

	it("sends a keyboard drag that never moved to its own column only", () => {
		const a = guest(args(layout, null, extra), LIST_LEFT[0]);
		expect(found(a).map((c) => c.id)).toEqual(["col-1"]);
	});

	it("has no target for a guest over a status group or a gap", () => {
		expect(found(guest(args(layout, null, extra), LIST_LEFT[2]))).toEqual([]);
		const below = { x: LIST_LEFT[2] + 40, y: TOP + 500 };
		expect(found(guest(args(layout, below, extra), 0))).toEqual([]);
	});

	it("keeps an own card out of a status group, also below it", () => {
		const below = { x: LIST_LEFT[2] + 40, y: TOP + 500 };
		expect(found(args(layout, below, extra))).toEqual([]);
		const keyboard = found(args(layout, null, extra));
		expect(keyboard.map((c) => String(c.id))).not.toContain(
			"status-group-To Do",
		);
	});
});
