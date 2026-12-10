import { describe, expect, it } from "vitest";
import { MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";
import type { MyWorkStatusGroup } from "./myWorkStatus";

const EXPECTED_TONES: Record<MyWorkStatusGroup, string> = {
	backlog: "lavender",
	started: "butter",
	completed: "mint",
	canceled: "rose",
	other: "sky",
};

describe("MY_WORK_GROUP_STYLE", () => {
	it.each(
		Object.entries(EXPECTED_TONES),
	)("gives the %s group a %s tray with a -700 icon", (group, tone) => {
		const style = MY_WORK_GROUP_STYLE[group as MyWorkStatusGroup];
		expect(style.tray).toContain(`bg-cat-${tone}-100`);
		expect(style.iconTone).toBe(`text-cat-${tone}-700`);
		expect(style.icon).toBeTruthy();
	});
});
