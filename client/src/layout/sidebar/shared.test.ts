import { describe, expect, it } from "vitest";
import { navLinkClass } from "./shared";

describe("navLinkClass", () => {
	it.each([
		true,
		false,
	])("gives press feedback that reduced motion turns off (active=%s)", (isActive) => {
		const className = navLinkClass({ isActive });
		for (const token of [
			"active:scale-[0.98]",
			"transition-[color,background-color,scale]",
			"duration-150",
			"ease-out",
			"motion-reduce:transition-none",
			"motion-reduce:active:scale-100",
		])
			expect(className).toContain(token);
	});
});
