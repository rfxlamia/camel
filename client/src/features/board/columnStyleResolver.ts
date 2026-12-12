import type { Column } from "./boardTypes";
import {
	COLUMN_PALETTES,
	type ColumnHue,
	getNamedColumnHue,
} from "./columnColors";
import { deriveBackgroundColor, isStoredOklchColor } from "./columnColorUtils";

export type ColumnAppearance =
	| { kind: "wip"; className: string }
	| { kind: "default" | "legacy"; className: string; iconClassName: string }
	| {
			kind: "inline";
			style: { borderColor: string; backgroundColor: string };
	  };

const WIP_CLASSES = "border-error-500/40 bg-error-100/40";
const OPEN_HUES: readonly ColumnHue[] = [
	"lavender",
	"sky",
	"butter",
	"peach",
	"rose",
];

/**
 * A column's own colour, apart from any WIP warning: a stored custom OKLCH
 * colour, a template hue, or a default hue (mint when done, else by id).
 * Every view that paints a column uses this so they all agree.
 */
export type ColumnPalette =
	| { kind: "inline"; color: string }
	| { kind: "legacy" | "default"; hue: ColumnHue };

export function resolveColumnPalette({
	id,
	isDone,
	color,
}: Pick<Column, "id" | "isDone" | "color">): ColumnPalette {
	if (color && isStoredOklchColor(color)) return { kind: "inline", color };
	const named = color ? getNamedColumnHue(color) : undefined;
	if (named) return { kind: "legacy", hue: named };
	return {
		kind: "default",
		hue: isDone ? "mint" : OPEN_HUES[Math.abs(id - 1) % OPEN_HUES.length],
	};
}

export function resolveColumnAppearance(
	column: Pick<Column, "id" | "isDone" | "color">,
	isWipOver: boolean,
): ColumnAppearance {
	if (isWipOver) {
		return { kind: "wip", className: WIP_CLASSES };
	}

	const resolved = resolveColumnPalette(column);
	if (resolved.kind === "inline") {
		return {
			kind: "inline",
			style: {
				borderColor: resolved.color,
				backgroundColor: deriveBackgroundColor(resolved.color),
			},
		};
	}
	const palette = COLUMN_PALETTES[resolved.hue];
	return {
		kind: resolved.kind,
		className: `border-transparent ${palette.className}`,
		iconClassName: palette.iconClassName,
	};
}
