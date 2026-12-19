// @vitest-environment node
import { describe, expect, it } from "vitest";
import * as atoms from "./atomClasses";
import { linkClass, proseLinkClass, tagClass } from "./atomClasses";

const tokens = (s: string) => s.split(/\s+/);

describe("input atoms (#362)", () => {
	it("are gone: fields use the shared controls in shared/ui", () => {
		for (const name of ["inputBaseClass", "inputOkClass", "inputErrClass"])
			expect(Object.keys(atoms), name).not.toContain(name);
	});
});

describe("tag and link atoms", () => {
	it("tag is a 12px semibold pill", () => {
		for (const c of [
			"rounded-pill",
			"text-xs",
			"font-semibold",
			"px-2.5",
			"py-1",
		]) {
			expect(tokens(tagClass)).toContain(c);
		}
	});

	it("standalone link underlines on hover only", () => {
		expect(tokens(linkClass)).toContain("font-semibold");
		expect(tokens(linkClass)).toContain("hover:underline");
		expect(tokens(linkClass)).not.toContain("underline");
	});

	it("prose link is permanently underlined", () => {
		expect(tokens(proseLinkClass)).toContain("underline");
		expect(tokens(proseLinkClass)).toContain("font-semibold");
		expect(tokens(proseLinkClass)).not.toContain("hover:underline");
	});
});
