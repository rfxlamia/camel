export const COLUMN_PALETTES = {
	lavender: {
		label: "Lavender",
		className: "bg-cat-lavender-100",
		iconClassName: "text-cat-lavender-700",
		swatch: "var(--color-cat-lavender-700)",
	},
	peach: {
		label: "Peach",
		className: "bg-cat-peach-100",
		iconClassName: "text-cat-peach-700",
		swatch: "var(--color-cat-peach-700)",
	},
	sky: {
		label: "Sky",
		className: "bg-cat-sky-100",
		iconClassName: "text-cat-sky-700",
		swatch: "var(--color-cat-sky-700)",
	},
	butter: {
		label: "Butter",
		className: "bg-cat-butter-100",
		iconClassName: "text-cat-butter-700",
		swatch: "var(--color-cat-butter-700)",
	},
	mint: {
		label: "Mint",
		className: "bg-cat-mint-100",
		iconClassName: "text-cat-mint-700",
		swatch: "var(--color-cat-mint-700)",
	},
	rose: {
		label: "Rose",
		className: "bg-cat-rose-100",
		iconClassName: "text-cat-rose-700",
		swatch: "var(--color-cat-rose-700)",
	},
};

// Keep the persisted template keys when rendering the updated palette.
export const TEMPLATE_COLUMN_PALETTES = {
	"powder-blue": COLUMN_PALETTES.lavender,
	"pale-sky": COLUMN_PALETTES.peach,
	"light-cyan": COLUMN_PALETTES.sky,
	"frozen-water": COLUMN_PALETTES.butter,
	turquoise: COLUMN_PALETTES.mint,
};

export function getNamedColumnPalette(color: string) {
	if (Object.hasOwn(TEMPLATE_COLUMN_PALETTES, color)) {
		return TEMPLATE_COLUMN_PALETTES[
			color as keyof typeof TEMPLATE_COLUMN_PALETTES
		];
	}
	return undefined;
}
