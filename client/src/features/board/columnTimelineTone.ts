import type { CSSProperties } from "react";
import { CATEGORY_PALETTES } from "../../shared/trackerPalette";
import type { Column } from "./boardTypes";
import {
	deriveAccentColor,
	deriveBackgroundColor,
	deriveInkColor,
} from "./columnColorUtils";
import { resolveColumnPalette } from "./columnStyleResolver";

/** How a column is painted on the Timeline: sidebar dot, band, and bars. */
export interface ColumnTimelineTone {
	dotClassName: string;
	bandClassName: string;
	barClassName: string;
	dotStyle?: CSSProperties;
	bandStyle?: CSSProperties;
	barStyle?: CSSProperties;
}

/**
 * The Timeline colours of a column, from the same palette its board column
 * uses (template hue, default hue, or stored custom colour). A WIP warning
 * tints only the board column, so it is ignored here.
 */
export function columnTimelineTone(
	column: Pick<Column, "id" | "isDone" | "color">,
): ColumnTimelineTone {
	const palette = resolveColumnPalette(column);
	if (palette.kind === "inline") {
		return {
			dotClassName: "",
			bandClassName: "",
			barClassName: "",
			dotStyle: { backgroundColor: deriveAccentColor(palette.color) },
			bandStyle: { backgroundColor: deriveBackgroundColor(palette.color) },
			barStyle: {
				color: deriveInkColor(palette.color),
				"--roadmap-accent": deriveAccentColor(palette.color),
			} as CSSProperties,
		};
	}
	const tone = CATEGORY_PALETTES[palette.hue];
	return {
		dotClassName: tone.dot,
		bandClassName: tone.surface,
		barClassName: `${tone.ink} ${tone.roadmap}`,
	};
}
