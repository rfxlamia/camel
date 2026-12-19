import { describe, expect, it } from "vitest";
import { doneAtOnMove, sourceIsDoneForMove } from "./done-at-on-move.js";

function rawSql(value: unknown): string {
	if (typeof value !== "object" || value === null) return "";
	const operationNode = (
		value as {
			toOperationNode?: () => { sqlFragments?: readonly string[] };
		}
	).toOperationNode?.();
	return operationNode?.sqlFragments?.join("") ?? "";
}

describe("doneAtOnMove", () => {
	it("keeps the current done_at when both columns are done", () => {
		expect(rawSql(doneAtOnMove(true, true))).toBe("done_at");
	});

	it("stamps now when a card enters Done from a column that is not done", () => {
		expect(rawSql(doneAtOnMove(true, false))).toBe("now()");
	});

	it("clears done_at when the destination is not done", () => {
		expect(doneAtOnMove(false, true)).toBeNull();
		expect(doneAtOnMove(false, false)).toBeNull();
	});
});

describe("sourceIsDoneForMove", () => {
	it("uses the target flag for a reorder inside one column", () => {
		expect(
			sourceIsDoneForMove({
				isSameColumn: true,
				targetIsDone: true,
				sourceColumnId: 4,
				siblingColumns: [],
			}),
		).toBe(true);
	});

	it("reads the source sibling when the card changes column", () => {
		const siblingColumns = [
			{ id: 4, is_done: false },
			{ id: 9, is_done: true },
		];
		expect(
			sourceIsDoneForMove({
				isSameColumn: false,
				targetIsDone: true,
				sourceColumnId: 4,
				siblingColumns,
			}),
		).toBe(false);
		expect(
			sourceIsDoneForMove({
				isSameColumn: false,
				targetIsDone: false,
				sourceColumnId: 9,
				siblingColumns,
			}),
		).toBe(true);
	});

	it("reports a missing source column instead of treating it as not done", () => {
		expect(
			sourceIsDoneForMove({
				isSameColumn: false,
				targetIsDone: true,
				sourceColumnId: 4,
				siblingColumns: [{ id: 9, is_done: true }],
			}),
		).toBe("missing");
	});
});
