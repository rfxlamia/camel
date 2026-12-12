/** Category pastel classes by hue (see the creative brief, Category Pastels). */
export const CATEGORY_PALETTES = {
	lavender: {
		dot: "bg-cat-lavender-500",
		surface: "bg-cat-lavender-100",
		ink: "text-cat-lavender-700",
		mark: "border-cat-lavender-500 bg-cat-lavender-100",
		roadmap: "[--roadmap-accent:var(--color-cat-lavender-500)]",
	},
	sky: {
		dot: "bg-cat-sky-500",
		surface: "bg-cat-sky-100",
		ink: "text-cat-sky-700",
		mark: "border-cat-sky-500 bg-cat-sky-100",
		roadmap: "[--roadmap-accent:var(--color-cat-sky-500)]",
	},
	butter: {
		dot: "bg-cat-butter-500",
		surface: "bg-cat-butter-100",
		ink: "text-cat-butter-700",
		mark: "border-cat-butter-500 bg-cat-butter-100",
		roadmap: "[--roadmap-accent:var(--color-cat-butter-500)]",
	},
	mint: {
		dot: "bg-cat-mint-500",
		surface: "bg-cat-mint-100",
		ink: "text-cat-mint-700",
		mark: "border-cat-mint-500 bg-cat-mint-100",
		roadmap: "[--roadmap-accent:var(--color-cat-mint-500)]",
	},
	peach: {
		dot: "bg-cat-peach-500",
		surface: "bg-cat-peach-100",
		ink: "text-cat-peach-700",
		mark: "border-cat-peach-500 bg-cat-peach-100",
		roadmap: "[--roadmap-accent:var(--color-cat-peach-500)]",
	},
	rose: {
		dot: "bg-cat-rose-500",
		surface: "bg-cat-rose-100",
		ink: "text-cat-rose-700",
		mark: "border-cat-rose-500 bg-cat-rose-100",
		roadmap: "[--roadmap-accent:var(--color-cat-rose-500)]",
	},
};

export type CategoryHue = keyof typeof CATEGORY_PALETTES;

const TRACKER_PALETTES = [
	CATEGORY_PALETTES.lavender,
	CATEGORY_PALETTES.sky,
	CATEGORY_PALETTES.butter,
	CATEGORY_PALETTES.mint,
	CATEGORY_PALETTES.peach,
	CATEGORY_PALETTES.rose,
];

const NEUTRAL_PALETTE = {
	dot: "bg-neutral-500",
	surface: "bg-neutral-100",
	ink: "text-neutral-700",
	mark: "border-neutral-500 bg-neutral-100",
	roadmap: "[--roadmap-accent:var(--color-neutral-500)]",
};

export function getTrackerPalette(id: number | null) {
	return id === null
		? NEUTRAL_PALETTE
		: TRACKER_PALETTES[id % TRACKER_PALETTES.length];
}
