import { converter } from "culori";

const toOklch = converter("oklch");

// Choose a hue without separating the brief's validated background and text pairs.
const labelPalette = [
	{ hue: 40, className: "bg-cat-peach-200 text-cat-peach-700" },
	{ hue: 90, className: "bg-cat-butter-200 text-cat-butter-700" },
	{ hue: 165, className: "bg-cat-mint-200 text-cat-mint-700" },
	{ hue: 240, className: "bg-cat-sky-200 text-cat-sky-700" },
	{ hue: 290, className: "bg-cat-lavender-200 text-cat-lavender-700" },
	{ hue: 355, className: "bg-cat-rose-200 text-cat-rose-700" },
];

function nearestLabelClasses(colour: string): string {
	const color = toOklch(colour);
	if (
		!color ||
		color.h === undefined ||
		color.c < 0.0001 ||
		color.alpha === 0
	) {
		return "bg-neutral-100 text-neutral-600";
	}

	const hue = ((color.h % 360) + 360) % 360;
	let nearest = labelPalette[0];
	let nearestDistance = Infinity;
	for (const category of labelPalette) {
		const angle = Math.abs(hue - category.hue);
		const distance = Math.min(angle, 360 - angle);
		if (distance < nearestDistance) {
			nearest = category;
			nearestDistance = distance;
		}
	}
	return nearest.className;
}

// Rows re-render on every filter keystroke; colours repeat, so cache them.
const cache = new Map<string, string>();

/** Category tag classes (`-200` bg + `-700` text) nearest to a stored colour. */
export function labelColorClasses(colour: string): string {
	let classes = cache.get(colour);
	if (classes === undefined) {
		classes = nearestLabelClasses(colour);
		cache.set(colour, classes);
	}
	return classes;
}
