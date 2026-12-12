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

export type ColumnHue = keyof typeof COLUMN_PALETTES;

// Keep the persisted template keys when rendering the updated palette.
export const TEMPLATE_COLUMN_HUES = {
	"powder-blue": "lavender",
	"pale-sky": "peach",
	"light-cyan": "sky",
	"frozen-water": "butter",
	turquoise: "mint",
} as const satisfies Record<string, ColumnHue>;

export const TEMPLATE_COLUMN_PALETTES = {
	"powder-blue": COLUMN_PALETTES[TEMPLATE_COLUMN_HUES["powder-blue"]],
	"pale-sky": COLUMN_PALETTES[TEMPLATE_COLUMN_HUES["pale-sky"]],
	"light-cyan": COLUMN_PALETTES[TEMPLATE_COLUMN_HUES["light-cyan"]],
	"frozen-water": COLUMN_PALETTES[TEMPLATE_COLUMN_HUES["frozen-water"]],
	turquoise: COLUMN_PALETTES[TEMPLATE_COLUMN_HUES.turquoise],
};

/** The hue a stored template colour key names, if it is one. */
export function getNamedColumnHue(color: string): ColumnHue | undefined {
	return Object.hasOwn(TEMPLATE_COLUMN_HUES, color)
		? TEMPLATE_COLUMN_HUES[color as keyof typeof TEMPLATE_COLUMN_HUES]
		: undefined;
}

export function getNamedColumnPalette(color: string) {
	const hue = getNamedColumnHue(color);
	return hue ? COLUMN_PALETTES[hue] : undefined;
}
