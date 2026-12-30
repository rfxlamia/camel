import { describe, expect, it } from "vitest";
import type { HumanColumn } from "../../lib/helpers.js";
import { buildBoardResponse } from "./index.js";

function makeColumn(
	overrides: Partial<HumanColumn> & { id: number },
): HumanColumn {
	return {
		title: `Col ${overrides.id}`,
		position: overrides.id,
		wip_limit: null,
		policy: "manual",
		is_done: false,
		is_signable: false,
		signable_assignee_id: null,
		color: null,
		status_role: "backlog",
		...overrides,
	};
}

function makeCard(overrides: {
	id: number;
	column_id: number;
	position?: number;
}) {
	return {
		id: overrides.id,
		column_id: overrides.column_id,
		title: `Card ${overrides.id}`,
		description: `Description ${overrides.id}`,
		position: overrides.position ?? overrides.id,
		version: 1,
		created_at: "2026-06-26T00:00:00Z",
		started_at: null,
		done_at: null,
		due_date: null,
	};
}

describe("buildBoardResponse", () => {
	it("returns each column's status role (#284)", () => {
		const result = buildBoardResponse(
			[makeColumn({ id: 1, status_role: "todo" })],
			[],
			new Map(),
		);

		expect(result.columns[0].statusRole).toBe("todo");
	});

	it("groups cards into the correct columns", () => {
		const columns = [makeColumn({ id: 1 }), makeColumn({ id: 2 })];
		const cards = [
			makeCard({ id: 10, column_id: 1 }),
			makeCard({ id: 20, column_id: 2 }),
			makeCard({ id: 30, column_id: 1 }),
		];

		const result = buildBoardResponse(columns, cards, new Map());

		expect(result.columns).toHaveLength(2);
		expect(result.columns[0].cards).toHaveLength(2);
		expect(result.columns[0].cards.map((c) => c.id)).toEqual([10, 30]);
		expect(result.columns[1].cards).toHaveLength(1);
		expect(result.columns[1].cards[0].id).toBe(20);
	});

	it("returns empty cards array for columns with no cards", () => {
		const columns = [
			makeColumn({ id: 1 }),
			makeColumn({ id: 2 }),
			makeColumn({ id: 3 }),
		];
		const cards = [makeCard({ id: 10, column_id: 1 })];

		const result = buildBoardResponse(columns, cards, new Map());

		expect(result.columns[0].cards).toHaveLength(1);
		expect(result.columns[1].cards).toHaveLength(0);
		expect(result.columns[2].cards).toHaveLength(0);
	});

	it("returns empty assignees when card has none", () => {
		const columns = [makeColumn({ id: 1 })];
		const cards = [makeCard({ id: 10, column_id: 1 })];

		const result = buildBoardResponse(columns, cards, new Map());

		expect(result.columns[0].cards[0].assignees).toEqual([]);
	});

	it("leaves recentComments out unless the previews are given (#271)", () => {
		const columns = [makeColumn({ id: 1 })];
		const cards = [makeCard({ id: 10, column_id: 1 })];

		const result = buildBoardResponse(columns, cards, new Map());

		expect("recentComments" in result.columns[0].cards[0]).toBe(false);
	});

	it("puts each card's comment previews on it, [] for none (#271)", () => {
		const columns = [makeColumn({ id: 1 })];
		const cards = [
			makeCard({ id: 10, column_id: 1 }),
			makeCard({ id: 11, column_id: 1 }),
		];
		const preview = {
			id: 1,
			body: "Sent to the client",
			truncated: false,
			imageCount: 0,
			author: null,
			createdAt: "2026-12-11T00:00:00.000Z",
		};

		const result = buildBoardResponse(
			columns,
			cards,
			new Map(),
			new Map(),
			new Map(),
			new Map([[10, [preview]]]),
		);

		expect(result.columns[0].cards[0]).toMatchObject({
			recentComments: [preview],
		});
		expect(result.columns[0].cards[1]).toMatchObject({ recentComments: [] });
	});

	it("maps assignees from the lookup map", () => {
		const columns = [makeColumn({ id: 1 })];
		const cards = [makeCard({ id: 10, column_id: 1 })];
		const assignees = new Map([
			[
				10,
				[
					{
						id: 42,
						username: "alice",
						displayName: "Alice W",
					},
				],
			],
		]);

		const result = buildBoardResponse(columns, cards, assignees);

		expect(result.columns[0].cards[0].assignees).toEqual([
			{ id: 42, username: "alice", displayName: "Alice W" },
		]);
	});

	it("preserves card ordering from input", () => {
		const columns = [makeColumn({ id: 1 })];
		const cards = [
			makeCard({ id: 30, column_id: 1, position: 3 }),
			makeCard({ id: 10, column_id: 1, position: 1 }),
			makeCard({ id: 20, column_id: 1, position: 2 }),
		];

		const result = buildBoardResponse(columns, cards, new Map());

		expect(result.columns[0].cards.map((c) => c.id)).toEqual([30, 10, 20]);
	});

	it("maps all card fields correctly", () => {
		const columns = [makeColumn({ id: 1 })];
		const cards = [
			{
				id: 10,
				column_id: 1,
				title: "My Card",
				description: "Details here",
				position: 5,
				version: 3,
				created_at: "2026-06-01T10:00:00Z",
				started_at: "2026-06-02T08:00:00Z",
				done_at: "2026-06-03T16:00:00Z",
				due_date: "2026-06-10",
			},
		];

		const result = buildBoardResponse(columns, cards, new Map());
		const card = result.columns[0].cards[0];

		expect(card).toEqual({
			id: 10,
			key: null,
			columnId: 1,
			columnName: null,
			itemType: "task",
			columnId: expect.any(Number),
			startDate: null,
			endDate: "2026-06-10",
			completedAt: "2026-06-03T16:00:00Z",
			title: "My Card",
			description: "Details here",
			position: 5,
			version: 3,
			createdAt: "2026-06-01T10:00:00Z",
			updatedAt: "2026-06-03T16:00:00Z",
			startedAt: "2026-06-02T08:00:00Z",
			doneAt: "2026-06-03T16:00:00Z",
			dueDate: "2026-06-10",
			status: null,
			priority: null,
			labels: [],
			projectId: null,
			projectName: null,
			phaseId: null,
			phaseName: null,
			epicId: null,
			sprintId: null,
			sprintPosition: null,
			parent: null,
			subtasks: { done: 0, total: 0, canceled: 0 },
			assignees: [],
			commentCount: 0,
			checklist: { done: 0, total: 0 },
		});
	});

	it("maps column fields correctly", () => {
		const columns = [
			{
				id: 5,
				title: "Done",
				position: 3,
				wip_limit: 5,
				policy: "auto",
				is_done: true,
				is_signable: false,
				signable_assignee_id: null,
				color: "powder-blue",
			},
		];

		const result = buildBoardResponse(columns, [], new Map());

		expect(result.columns[0]).toEqual({
			id: 5,
			title: "Done",
			position: 3,
			wipLimit: 5,
			policy: "auto",
			isDone: true,
			isSignable: false,
			signableAssigneeId: null,
			color: "powder-blue",
			subtaskCount: 0,
			projectId: null,
			cards: [],
		});
	});

	it("handles empty inputs gracefully", () => {
		const result = buildBoardResponse([], [], new Map());

		expect(result).toEqual({ columns: [] });
	});
});
