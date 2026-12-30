import { describe, expect, it } from "vitest";
import {
	type MergedWorkItemRow,
	serializeMergedWorkItem,
} from "./work-item-serializers.js";

const base = {
	id: 1,
	key_number: 7,
	title: "T",
	description: "",
	version: 1,
	created_at: new Date("2026-01-01T00:00:00.000Z"),
	updated_at: null,
	started_at: null,
	done_at: null,
	due_date: null,
	column_id: null,
	column_name: null,
	position: 1,
	plan_position: 1,
	start_date: null,
	end_date: null,
	completed_at: null,
	status_id: 1,
	status_name: "Backlog",
	status_kind: "status",
	status_position: 1,
	status_colour: "grey",
	status_category: "backlog",
	status_slot: "backlog",
	priority_id: null,
	priority_name: null,
	priority_kind: null,
	priority_position: null,
	priority_colour: null,
	project_id: null,
	phase_id: null,
} as unknown as MergedWorkItemRow;

describe("work item checklist counts (#237)", () => {
	it("uses the column for membership and shares Board dates on Subtasks", () => {
		const done = new Date("2026-12-03T10:00:00Z");
		expect(
			serializeMergedWorkItem(
				{
					...base,
					item_type: "subtask",
					column_id: 3,
					column_name: "Done",
					due_date: "2026-12-03",
					done_at: done,
				},
				"TE",
				[],
			),
		).toMatchObject({
			itemType: "subtask",
			source: "board",
			columnId: 3,
			columnName: "Done",
			dueDate: "2026-12-03",
			endDate: "2026-12-03",
			doneAt: done.toISOString(),
			completedAt: done.toISOString(),
		});
	});

	it("carries checklist counts on tracker and board items", () => {
		const counts = { checklist_done: 2, checklist_total: 5 };
		expect(
			serializeMergedWorkItem({ ...base, ...counts }, "TE", []).checklist,
		).toEqual({ done: 2, total: 5 });
		expect(
			serializeMergedWorkItem(
				{ ...base, ...counts, column_id: 3, column_name: "Todo" },
				"TE",
				[],
			).checklist,
		).toEqual({ done: 2, total: 5 });
	});

	it("defaults to 0/0 when the row has no counts", () => {
		expect(serializeMergedWorkItem(base, "TE", []).checklist).toEqual({
			done: 0,
			total: 0,
		});
	});
});
