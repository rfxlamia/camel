const PROJECT_PALETTE = [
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

export function getProjectPalette(projectId: number) {
	return PROJECT_PALETTE[projectId % PROJECT_PALETTE.length];
}
