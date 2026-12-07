import type { Column } from "./boardTypes";
import { COLUMN_PALETTES, getNamedColumnPalette } from "./columnColors";
import { deriveBackgroundColor, isStoredOklchColor } from "./columnColorUtils";

export type ColumnAppearance =
	| { kind: "wip"; className: string }
	| { kind: "default" | "legacy"; className: string; iconClassName: string }
	| {
			kind: "inline";
			style: { borderColor: string; backgroundColor: string };
	  };

const WIP_CLASSES = "border-error-500/40 bg-error-100/40";
const OPEN_PALETTE = [
	COLUMN_PALETTES.lavender,
	COLUMN_PALETTES.sky,
	COLUMN_PALETTES.butter,
	COLUMN_PALETTES.peach,
	COLUMN_PALETTES.rose,
] as const;

export function resolveColumnAppearance(
	{ id, isDone, color }: Pick<Column, "id" | "isDone" | "color">,
	isWipOver: boolean,
): ColumnAppearance {
	if (isWipOver) {
		return { kind: "wip", className: WIP_CLASSES };
	}

	if (color && isStoredOklchColor(color)) {
		return {
			kind: "inline",
			style: {
				borderColor: color,
				backgroundColor: deriveBackgroundColor(color),
			},
		};
	}

	const namedPalette = color ? getNamedColumnPalette(color) : undefined;
	const defaultPalette = isDone
		? COLUMN_PALETTES.mint
		: OPEN_PALETTE[Math.abs(id - 1) % OPEN_PALETTE.length];
	const palette = namedPalette ?? defaultPalette;
	return {
		kind: namedPalette ? "legacy" : "default",
		className: `border-transparent ${palette.className}`,
		iconClassName: palette.iconClassName,
	};
}
