// @vitest-environment node
import { describe, expect, it } from "vitest";
import { nameClashes } from "./milestoneNameClash";

describe("nameClashes", () => {
	it("flags a name an existing phase uses, ignoring case and spaces", () => {
		const rows = [
			{ id: 1, name: " beta " },
			{ id: 2, name: "GA" },
		];
		expect([...nameClashes(rows, ["Beta"])]).toEqual([1]);
	});

	it("flags every row that shares a name with another row", () => {
		const rows = [
			{ id: 1, name: "Go" },
			{ id: 2, name: "GO" },
			{ id: 3, name: "Other" },
		];
		expect([...nameClashes(rows, [])]).toEqual([1, 2]);
	});

	it("flags an empty name and nothing else when all are free", () => {
		expect([...nameClashes([{ id: 1, name: "  " }], [])]).toEqual([1]);
		expect(nameClashes([{ id: 1, name: "New" }], ["Old"]).size).toBe(0);
	});
});
