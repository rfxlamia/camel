import { describe, expect, it } from "vitest";
import { wouldCreateCycle } from "./tracker-dependency-graph.js";

const link = (predecessorId: number, successorId: number) => ({
	predecessorId,
	successorId,
});

describe("wouldCreateCycle", () => {
	it("allows the first link", () => {
		expect(wouldCreateCycle([], 1, 2)).toBe(false);
	});

	it("rejects a task linked to itself", () => {
		expect(wouldCreateCycle([], 1, 1)).toBe(true);
	});

	it("rejects the opposite of an existing link", () => {
		expect(wouldCreateCycle([link(1, 2)], 2, 1)).toBe(true);
	});

	it("rejects closing a longer chain", () => {
		expect(wouldCreateCycle([link(1, 2), link(2, 3)], 3, 1)).toBe(true);
	});

	it("allows two paths to the same task", () => {
		const links = [link(1, 2), link(1, 3), link(2, 4)];
		expect(wouldCreateCycle(links, 3, 4)).toBe(false);
	});

	it("ignores chains that do not lead back", () => {
		expect(wouldCreateCycle([link(1, 2), link(3, 4)], 2, 3)).toBe(false);
	});
});
