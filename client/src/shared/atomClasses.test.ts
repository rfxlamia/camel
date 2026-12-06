import { describe, expect, it } from "vitest";
import {
	inputBaseClass,
	inputErrClass,
	inputOkClass,
	linkClass,
	proseLinkClass,
	tagClass,
} from "./atomClasses";
import { ticketIntakeInputClass } from "./inputClass";

const tokens = (s: string) => s.split(/\s+/);

describe("input atoms", () => {
	it("base carries no border color, padding or size", () => {
		expect(inputBaseClass).not.toMatch(
			/(^|\s)border-(neutral|primary|error)-\d/,
		);
		expect(inputBaseClass).not.toMatch(
			/(^|\s)(p[xy]?-\d|text-(sm|base|xs)(\s|$))/,
		);
	});

	it("ok and err are mutually exclusive on border color", () => {
		expect(inputOkClass).toContain("border-neutral-500");
		expect(inputOkClass).not.toContain("border-error-500");
		expect(inputErrClass).toContain("border-error-500");
		expect(inputErrClass).not.toMatch(/border-neutral-\d/);
		expect(inputErrClass).not.toContain("focus:border-primary-600");
	});

	it("disabled rules live in base", () => {
		expect(inputBaseClass).toContain("disabled:border-neutral-200");
	});

	it("ticketIntakeInputClass has the neutral-500 border exactly once", () => {
		const hits = tokens(ticketIntakeInputClass).filter(
			(t) => t === "border-neutral-500",
		);
		expect(hits).toHaveLength(1);
	});
});

describe("tag and link atoms", () => {
	it("tag is a 12px semibold pill", () => {
		for (const c of [
			"rounded-full",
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
