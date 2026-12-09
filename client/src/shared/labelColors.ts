import { converter } from "culori";

const toOklch = converter("oklch");

// Choose a hue without separating the brief's validated background and text pairs.
const labelPalette = [
	{ hue: 40, bg: "bg-cat-peach-200", text: "text-cat-peach-700" },
	{ hue: 90, bg: "bg-cat-butter-200", text: "text-cat-butter-700" },
	{ hue: 165, bg: "bg-cat-mint-200", text: "text-cat-mint-700" },
	{ hue: 240, bg: "bg-cat-sky-200", text: "text-cat-sky-700" },
	{ hue: 290, bg: "bg-cat-lavender-200", text: "text-cat-lavender-700" },
	{ hue: 355, bg: "bg-cat-rose-200", text: "text-cat-rose-700" },
];

type LabelTone = { bg: string; text: string };

const NEUTRAL: LabelTone = { bg: "bg-neutral-100", text: "text-neutral-600" };

function nearestLabelTone(colour: string): LabelTone {
	const color = toOklch(colour);
	if (
		!color ||
		color.h === undefined ||
		color.c < 0.0001 ||
		color.alpha === 0
	) {
		return NEUTRAL;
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
	return nearest;
}

// Rows re-render on every filter keystroke; colours repeat, so cache them.
const cache = new Map<string, LabelTone>();

function labelTone(colour: string): LabelTone {
	let tone = cache.get(colour);
	if (tone === undefined) {
		tone = nearestLabelTone(colour);
		cache.set(colour, tone);
	}
	return tone;
}

/** Category tag classes (`-200` bg + `-700` text) nearest to a stored colour. */
export function labelColorClasses(colour: string): string {
	const tone = labelTone(colour);
	return `${tone.bg} ${tone.text}`;
}

/** Text-only tone for plain-text tags; `-700` on white beats the brief's `-700` on `-200`. */
export function labelToneClass(colour: string): string {
	return labelTone(colour).text;
}
