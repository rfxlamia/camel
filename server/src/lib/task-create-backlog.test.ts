import { expect, it, vi } from "vitest";
import { getHumanColumns } from "./helpers.js";
import {
	BACKLOG_CHANGED_MESSAGE,
	backlogConflictMessage,
	lockTaskBacklog,
	NO_BACKLOG_MESSAGE,
	WIP_FULL_MESSAGE,
} from "./task-create-backlog.js";

vi.mock("./helpers.js", () => ({ getHumanColumns: vi.fn() }));

function setup(count = 0, stale = false) {
	const column = {
		id: 3,
		position: 1,
		status_role: "backlog" as const,
		is_done: false,
		wip_limit: 2,
		is_signable: false,
		signable_assignee_id: null,
		title: "Inbox",
		policy: "",
		color: null,
	};
	vi.mocked(getHumanColumns).mockResolvedValue([
		{ ...column, id: 1, position: 0, is_done: true },
		{ ...column, id: 2, position: 2 },
		{ ...column, id: 4 },
		column,
	]);
	const query = {
		select: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		forUpdate: vi.fn().mockReturnThis(),
		executeTakeFirst: vi.fn().mockResolvedValue(stale ? undefined : column),
		executeTakeFirstOrThrow: vi.fn().mockResolvedValue({ n: count }),
	};
	const trx = { selectFrom: vi.fn(() => query) };
	return { query, trx, run: () => lockTaskBacklog(trx as never, 7) };
}

it("locks the first active human Backlog by position and id and counts live cards", async () => {
	const { query, trx, run } = setup(1);
	expect(await run()).toMatchObject({ kind: "ready", column: { id: 3 } });
	expect(getHumanColumns).toHaveBeenCalledWith(trx, 7, null);
	expect(query.forUpdate).toHaveBeenCalledOnce();
	expect(query.where.mock.calls).toEqual(
		expect.arrayContaining([
			["workspace_id", "=", 7],
			["board_id", "is", null],
			["id", "=", 3],
			["is_done", "=", false],
			["status_role", "=", "backlog"],
			["column_id", "=", 3],
			["deleted_at", "is", null],
		]),
	);
});
it("does not fall through to another Backlog when full", async () => {
	const { run, query } = setup(2);
	expect(await run()).toEqual({ kind: "full" });
	expect(query.forUpdate).toHaveBeenCalledOnce();
});
it("reports a changed selection, not a missing Backlog, when the column changed role before the lock (#420)", async () => {
	const { run, query } = setup(0, true);
	expect(await run()).toEqual({ kind: "changed" });
	expect(query.executeTakeFirstOrThrow).not.toHaveBeenCalled();
});
it("does not create a task without a Backlog", async () => {
	const { run, trx } = setup();
	vi.mocked(getHumanColumns).mockResolvedValue([]);
	expect(await run()).toEqual({ kind: "missing" });
	expect(trx.selectFrom).not.toHaveBeenCalled();
});
it.each([
	["missing", NO_BACKLOG_MESSAGE],
	["changed", BACKLOG_CHANGED_MESSAGE],
	["full", WIP_FULL_MESSAGE],
] as const)("explains a %s Backlog conflict", (kind, message) => {
	expect(backlogConflictMessage(kind)).toBe(message);
});
it("tells callers a changed Backlog is worth retrying", () => {
	expect(BACKLOG_CHANGED_MESSAGE).toMatch(/try again/i);
	expect(BACKLOG_CHANGED_MESSAGE).not.toBe(NO_BACKLOG_MESSAGE);
	expect(NO_BACKLOG_MESSAGE).toBe("No Backlog column is configured");
});
