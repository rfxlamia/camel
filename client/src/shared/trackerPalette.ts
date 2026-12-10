const TRACKER_PALETTES = [
	{
		dot: "bg-cat-lavender-500",
		surface: "bg-cat-lavender-100",
		ink: "text-cat-lavender-700",
	},
	{
		dot: "bg-cat-sky-500",
		surface: "bg-cat-sky-100",
		ink: "text-cat-sky-700",
	},
	{
		dot: "bg-cat-butter-500",
		surface: "bg-cat-butter-100",
		ink: "text-cat-butter-700",
	},
	{
		dot: "bg-cat-mint-500",
		surface: "bg-cat-mint-100",
		ink: "text-cat-mint-700",
	},
	{
		dot: "bg-cat-peach-500",
		surface: "bg-cat-peach-100",
		ink: "text-cat-peach-700",
	},
	{
		dot: "bg-cat-rose-500",
		surface: "bg-cat-rose-100",
		ink: "text-cat-rose-700",
	},
];

const NEUTRAL_PALETTE = {
	dot: "bg-neutral-500",
	surface: "bg-neutral-100",
	ink: "text-neutral-700",
};

export function getTrackerPalette(id: number | null) {
	return id === null
		? NEUTRAL_PALETTE
		: TRACKER_PALETTES[id % TRACKER_PALETTES.length];
}
