import { describe, expect, it } from "vitest";
import type { Column } from "./boardTypes";
import { resolveColumnAppearance } from "./columnStyleResolver";
import { columnTimelineTone } from "./columnTimelineTone";

type ColumnLook = Pick<Column, "id" | "isDone" | "color">;

const looks: ColumnLook[] = [
	{ id: 1, isDone: false, color: null },
	{ id: 2, isDone: false, color: null },
	{ id: 3, isDone: false, color: null },
	{ id: 4, isDone: false, color: null },
	{ id: 5, isDone: false, color: null },
	{ id: 6, isDone: false, color: null },
	{ id: 7, isDone: true, color: null },
	{ id: 8, isDone: false, color: "powder-blue" },
	{ id: 9, isDone: false, color: "pale-sky" },
	{ id: 10, isDone: false, color: "light-cyan" },
	{ id: 11, isDone: false, color: "frozen-water" },
	{ id: 12, isDone: true, color: "turquoise" },
	{ id: 13, isDone: false, color: "not-a-template" },
];

function boardHue(look: ColumnLook) {
	const appearance = resolveColumnAppearance(look, false);
	return appearance.kind === "inline"
		? null
		: appearance.className.match(/bg-cat-(\w+)-100/)?.[1];
}

describe("columnTimelineTone", () => {
	it.each(looks)("matches the board column hue for %o", (look) => {
		const hue = boardHue(look);
		expect(hue).toBeTruthy();
		const tone = columnTimelineTone(look);
		expect(tone.bandClassName).toBe(`bg-cat-${hue}-100`);
		expect(tone.dotClassName).toBe(`bg-cat-${hue}-500`);
		expect(tone.barClassName).toContain(`text-cat-${hue}-700`);
	});

	it("ignores a WIP warning, which only tints the board column", () => {
		const look = { id: 9, isDone: false, color: "pale-sky" };
		expect(resolveColumnAppearance(look, true).kind).toBe("wip");
		expect(columnTimelineTone(look).bandClassName).toBe("bg-cat-peach-100");
	});

	it("derives inline tones from a custom colour's hue", () => {
		const tone = columnTimelineTone({
			id: 1,
			isDone: false,
			color: "oklch(0.89 0.07 140)",
		});
		expect(tone).toMatchObject({
			dotClassName: "",
			bandClassName: "",
			barClassName: "",
		});
		for (const style of [tone.dotStyle, tone.bandStyle, tone.barStyle]) {
			expect(JSON.stringify(style)).toMatch(/oklch\([^)]* 140\)/);
		}
	});
});
