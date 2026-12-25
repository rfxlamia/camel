import type { CSSProperties } from "react";
import {
	CATEGORY_PALETTES,
	type getTrackerPalette,
} from "../../shared/trackerPalette";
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
			bandClassName: "custom-column",
			barClassName: "",
			dotStyle: { backgroundColor: deriveAccentColor(palette.color) },
			bandStyle: {
				backgroundColor: deriveBackgroundColor(palette.color),
				"--column-color": palette.color,
			} as CSSProperties,
			barStyle: {
				color: `var(--timeline-ink, ${deriveInkColor(palette.color)})`,
				"--roadmap-accent": deriveAccentColor(palette.color),
			} as CSSProperties,
		};
	}
	return paletteTimelineTone(CATEGORY_PALETTES[palette.hue]);
}

/** The Timeline colours of a palette, such as the neutral one (#490). */
export function paletteTimelineTone(
	palette: ReturnType<typeof getTrackerPalette>,
): ColumnTimelineTone {
	return {
		dotClassName: palette.dot,
		bandClassName: palette.surface,
		barClassName: `${palette.ink} ${palette.roadmap}`,
	};
}
