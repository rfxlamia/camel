import { describe, expect, it } from "vitest";
import {
	NEEDS_BACKLOG_MESSAGE,
	NEEDS_DONE_MESSAGE,
	type RequiredColumnInput,
	removedRequirement,
} from "./required-columns.js";

const col = (
	id: number,
	status_role: RequiredColumnInput["status_role"],
	is_done = false,
): RequiredColumnInput => ({ id, status_role, is_done });

const inbox = col(1, "backlog");
const doing = col(2, "in_progress");
const done = col(3, "in_progress", true);

describe("removedRequirement", () => {
	it("refuses to remove the last Backlog or Done", () => {
		const all = [inbox, doing, done];
		expect(removedRequirement(all, [doing, done], 1)).toBe(
			NEEDS_BACKLOG_MESSAGE,
		);
		expect(removedRequirement(all, [inbox, doing], 3)).toBe(NEEDS_DONE_MESSAGE);
	});

	it("allows removing one of two Backlog columns", () => {
		const ideas = col(4, "backlog");
		expect(removedRequirement([inbox, ideas, done], [ideas, done], 1)).toBe(
			null,
		);
	});

	it("keeps the only Backlog even when another column becomes one", () => {
		const oldDone = col(3, "backlog", true);
		const before = [inbox, oldDone];
		const after = [{ ...inbox, is_done: true }, col(3, "backlog")];
		expect(removedRequirement(before, after, 1)).toBe(NEEDS_BACKLOG_MESSAGE);
	});

	it("lets a workflow with a gap change and be repaired", () => {
		expect(removedRequirement([doing], [{ ...doing, is_done: true }], 2)).toBe(
			null,
		);
		expect(removedRequirement([inbox, doing], [inbox], 2)).toBe(null);
	});
});
