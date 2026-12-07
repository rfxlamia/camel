import type { Column } from "./boardTypes";
import { COLUMN_STYLES, type ColumnColor } from "./columnColors";
import { deriveBackgroundColor, isStoredOklchColor } from "./columnColorUtils";

export type ColumnAppearance =
	| { kind: "wip"; className: string }
	| { kind: "default"; className: string; iconClassName: string }
	| { kind: "legacy"; className: string }
	| {
			kind: "inline";
			style: { borderColor: string; backgroundColor: string };
	  };

const WIP_CLASSES = "border-error-500/40 bg-error-100/40";
const OPEN_PALETTE = [
	{ className: "bg-cat-lavender-100", iconClassName: "text-cat-lavender-700" },
	{ className: "bg-cat-sky-100", iconClassName: "text-cat-sky-700" },
	{ className: "bg-cat-butter-100", iconClassName: "text-cat-butter-700" },
	{ className: "bg-cat-peach-100", iconClassName: "text-cat-peach-700" },
	{ className: "bg-cat-rose-100", iconClassName: "text-cat-rose-700" },
] as const;
const DONE_PALETTE = {
	className: "bg-cat-mint-100",
	iconClassName: "text-cat-mint-700",
};

function isLegacyColumnColor(color: string): color is ColumnColor {
	return color in COLUMN_STYLES;
}

export function resolveColumnAppearance(
	{ id, isDone, color }: Pick<Column, "id" | "isDone" | "color">,
	isWipOver: boolean,
): ColumnAppearance {
	if (isWipOver) {
		return { kind: "wip", className: WIP_CLASSES };
	}

	if (color && isLegacyColumnColor(color)) {
		return { kind: "legacy", className: COLUMN_STYLES[color] };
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

	const palette = isDone
		? DONE_PALETTE
		: OPEN_PALETTE[Math.abs(id - 1) % OPEN_PALETTE.length];
	return {
		kind: "default",
		className: `border-transparent ${palette.className}`,
		iconClassName: palette.iconClassName,
	};
}
