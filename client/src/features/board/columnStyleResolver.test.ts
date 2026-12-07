import { describe, expect, it } from "vitest";
import { resolveColumnAppearance } from "./columnStyleResolver";

const OKLCH_BORDER = "oklch(88% 0.09 47.3)";
const OPEN_COLUMN = { id: 1, isDone: false, color: null };

describe("resolveColumnAppearance", () => {
	it.each([
		["powder-blue", "lavender"],
		["pale-sky", "peach"],
		["light-cyan", "sky"],
		["frozen-water", "butter"],
		["turquoise", "mint"],
	])("renders saved %s with the %s board palette", (color, tint) => {
		const result = resolveColumnAppearance({ ...OPEN_COLUMN, color }, false);
		expect(result).toEqual({
			kind: "legacy",
			className: `border-transparent bg-cat-${tint}-100`,
			iconClassName: `text-cat-${tint}-700`,
		});
	});

	it("returns inline borderColor and derived backgroundColor for OKLCH strings", () => {
		const result = resolveColumnAppearance(
			{ ...OPEN_COLUMN, color: OKLCH_BORDER },
			false,
		);
		expect(result.kind).toBe("inline");
		if (result.kind === "inline") {
			expect(result.style.borderColor).toBe(OKLCH_BORDER);
			expect(result.style.backgroundColor).toMatch(/^oklch\(/);
		}
	});

	it("chooses matching default colors from the open column ID or done flag", () => {
		expect(resolveColumnAppearance(OPEN_COLUMN, false)).toEqual({
			kind: "default",
			className: "border-transparent bg-cat-lavender-100",
			iconClassName: "text-cat-lavender-700",
		});
		expect(resolveColumnAppearance({ ...OPEN_COLUMN, id: 2 }, false)).toEqual({
			kind: "default",
			className: "border-transparent bg-cat-sky-100",
			iconClassName: "text-cat-sky-700",
		});
		expect(
			resolveColumnAppearance({ ...OPEN_COLUMN, id: 2, isDone: true }, false),
		).toEqual({
			kind: "default",
			className: "border-transparent bg-cat-mint-100",
			iconClassName: "text-cat-mint-700",
		});
	});

	it("uses the column's default palette for invalid color strings", () => {
		expect(
			resolveColumnAppearance({ ...OPEN_COLUMN, color: "not-a-color" }, false),
		).toEqual(resolveColumnAppearance(OPEN_COLUMN, false));
	});

	it("returns WIP error classes when over limit, overriding any color", () => {
		for (const color of ["powder-blue", OKLCH_BORDER, null]) {
			expect(resolveColumnAppearance({ ...OPEN_COLUMN, color }, true)).toEqual({
				kind: "wip",
				className: "border-error-500/40 bg-error-100/40",
			});
		}
	});
});
