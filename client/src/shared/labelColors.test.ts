import { describe, expect, it } from "vitest";
import { labelColorClasses, labelToneClass } from "./labelColors";

describe("labelColorClasses", () => {
	it.each([
		["oklch(70% 0.15 40)", "bg-cat-peach-200 text-cat-peach-700"],
		["oklch(70% 0.15 92)", "bg-cat-butter-200 text-cat-butter-700"],
		["oklch(70% 0.15 160)", "bg-cat-mint-200 text-cat-mint-700"],
		["oklch(70% 0.15 235)", "bg-cat-sky-200 text-cat-sky-700"],
		["oklch(70% 0.15 290)", "bg-cat-lavender-200 text-cat-lavender-700"],
		["oklch(70% 0.15 5)", "bg-cat-rose-200 text-cat-rose-700"],
	])("maps %s to the nearest category pair", (colour, classes) => {
		expect(labelColorClasses(colour)).toBe(classes);
	});

	it.each([
		"#000000",
		"#808080",
		"transparent",
		"not a colour",
		"",
	])("falls back to neutral for %j", (colour) => {
		expect(labelColorClasses(colour)).toBe("bg-neutral-100 text-neutral-600");
	});

	it("returns the same classes for a repeated colour", () => {
		expect(labelColorClasses("#4e759d")).toBe(labelColorClasses("#4e759d"));
	});

	it("gives the text-only tone for plain-text tags", () => {
		expect(labelToneClass("oklch(70% 0.15 5)")).toBe("text-cat-rose-700");
		expect(labelToneClass("#808080")).toBe("text-neutral-600");
	});
});
