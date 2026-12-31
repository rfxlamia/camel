import { beforeEach, describe, expect, it, vi } from "vitest";

const deps = vi.hoisted(() => ({
	buildDefaultWorkspaceAccessDeps: vi.fn(() => ({ stub: "deps" })),
	buildRemoveMemberDep: vi.fn(() => "remove-member-dep"),
}));

vi.mock("./workspace-access-deps.js", () => deps);

import {
	createDefaultWorkspaceAccessDeps,
	createRemoveMemberDep,
	createScopedBoardService,
	getHumanColumns,
	recordActivity,
	serializeWorkspaceList,
	workspaceAccessService,
} from "./helpers.js";

const actor = { id: 3, name: "Ana", email: "ana@example.com" } as never;

function insertExecutor(execute = vi.fn().mockResolvedValue(undefined)) {
	const values = vi.fn(() => ({ execute }));
	const insertInto = vi.fn(() => ({ values }));
	return { exec: { insertInto } as never, insertInto, values, execute };
}

describe("recordActivity", () => {
	it("writes nulls and an empty payload when options are omitted", async () => {
		const { exec, insertInto, values } = insertExecutor();

		await recordActivity(exec, actor, 7, "create", {});

		expect(insertInto).toHaveBeenCalledWith("card_events");
		expect(values).toHaveBeenCalledWith({
			board_visible: true,
			card_id: null,
			from_column_id: null,
			to_column_id: null,
			actor_id: 3,
			event_type: "create",
			payload: "{}",
			workspace_id: 7,
		});
	});

	it("stores off-board visibility with the event", async () => {
		const { exec, values } = insertExecutor();
		await recordActivity(exec, actor, 7, "update", {
			cardId: 5,
			boardVisible: false,
		});
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({ card_id: 5, board_visible: false }),
		);
	});

	it("keeps provided ids, including 0, and serializes the payload", async () => {
		const { exec, values } = insertExecutor();

		await recordActivity(exec, actor, 7, "move", {
			cardId: 0,
			fromColumnId: 1,
			toColumnId: 2,
			payload: { reason: "drag" },
		});

		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({
				card_id: 0,
				from_column_id: 1,
				to_column_id: 2,
				payload: JSON.stringify({ reason: "drag" }),
			}),
		);
	});

	it("propagates a failed insert", async () => {
		const failure = new Error("insert failed");
		const { exec } = insertExecutor(vi.fn().mockRejectedValue(failure));

		await expect(
			recordActivity(exec, actor, 7, "update", { payload: undefined }),
		).rejects.toBe(failure);
	});
});

describe("getHumanColumns", () => {
	it("selects the workspace's board columns in position order", async () => {
		const rows = [{ id: 1, title: "Todo" }];
		const chain = {
			select: vi.fn(() => chain),
			where: vi.fn(() => chain),
			orderBy: vi.fn(() => chain),
			execute: vi.fn().mockResolvedValue(rows),
		};
		const selectFrom = vi.fn(() => chain);

		const result = await getHumanColumns({ selectFrom } as never, 7);

		expect(result).toBe(rows);
		expect(selectFrom).toHaveBeenCalledWith("columns");
		expect(chain.select).toHaveBeenCalledWith([
			"id",
			"title",
			"position",
			"wip_limit",
			"policy",
			"is_done",
			"is_signable",
			"signable_assignee_id",
			"color",
			"status_role",
		]);
		expect(chain.where).toHaveBeenCalledWith("workspace_id", "=", 7);
		expect(chain.where).toHaveBeenCalledWith("board_id", "is", null);
		expect(chain.orderBy).toHaveBeenCalledWith("position");
	});
});

describe("serializeWorkspaceList", () => {
	it("keeps memberCount 0, omits an absent one, and strips extra fields", () => {
		// Runtime callers pass DB rows with extra columns; the cast mirrors that.
		const result = serializeWorkspaceList({
			workspaces: [
				{ id: 1, name: "A", role: "owner", isPersonal: true, memberCount: 0 },
				{ id: 2, name: "B", role: "member", isPersonal: false, secret: "x" },
			],
			invites: [
				{
					id: 5,
					workspaceId: 9,
					workspaceName: "Team",
					role: "member",
					token: "hidden",
				},
			],
		} as never);

		expect(result).toStrictEqual({
			workspaces: [
				{ id: 1, name: "A", role: "owner", isPersonal: true, memberCount: 0 },
				{ id: 2, name: "B", role: "member", isPersonal: false },
			],
			pendingInvites: [
				{ id: 5, workspaceId: 9, workspaceName: "Team", role: "member" },
			],
		});
	});

	it("passes a workspace timezone through and omits an absent one", () => {
		const result = serializeWorkspaceList({
			workspaces: [
				{
					id: 1,
					name: "A",
					role: "owner",
					isPersonal: false,
					timezone: "Asia/Jakarta",
				},
				{ id: 2, name: "B", role: "owner", isPersonal: false },
			],
			invites: [],
		});

		expect(result.workspaces).toStrictEqual([
			{
				id: 1,
				name: "A",
				role: "owner",
				isPersonal: false,
				timezone: "Asia/Jakarta",
			},
			{ id: 2, name: "B", role: "owner", isPersonal: false },
		]);
	});

	it("serializes empty lists", () => {
		expect(serializeWorkspaceList({ workspaces: [], invites: [] })).toEqual({
			workspaces: [],
			pendingInvites: [],
		});
	});
});

describe("createScopedBoardService", () => {
	function service(
		membership: { role: string } | null,
		card: { id: number; workspaceId: number; title: string } | null = null,
	) {
		const scoped = {
			getMembership: vi.fn().mockResolvedValue(membership),
			getCardById: vi.fn().mockResolvedValue(card),
			getBoardRows: vi.fn().mockResolvedValue([]),
			getActivityRows: vi.fn().mockResolvedValue([]),
		};
		return { scoped, svc: createScopedBoardService(scoped) };
	}
	const notFound = { status: 404, error: "Not found" };

	it("never looks a card up for a non-member", async () => {
		const { scoped, svc } = service(null);

		await expect(
			svc.getCard({ userId: 1, workspaceId: 2, cardId: 42 }),
		).resolves.toEqual(notFound);
		expect(scoped.getCardById).not.toHaveBeenCalled();
	});

	it("hides a card that belongs to another workspace", async () => {
		const { svc } = service(
			{ role: "member" },
			{ id: 42, workspaceId: 9, title: "Other" },
		);

		await expect(
			svc.getCard({ userId: 1, workspaceId: 2, cardId: 42 }),
		).resolves.toEqual(notFound);
	});

	it("returns 404 for a missing card", async () => {
		const { svc } = service({ role: "member" });

		await expect(
			svc.getCard({ userId: 1, workspaceId: 2, cardId: 42 }),
		).resolves.toEqual(notFound);
	});

	it("returns a member's card from the same workspace", async () => {
		const card = { id: 42, workspaceId: 2, title: "Mine" };
		const { scoped, svc } = service({ role: "member" }, card);

		await expect(
			svc.getCard({ userId: 1, workspaceId: 2, cardId: 42 }),
		).resolves.toBe(card);
		expect(scoped.getMembership).toHaveBeenCalledWith(2, 1);
		expect(scoped.getCardById).toHaveBeenCalledWith(2, 42);
	});

	it("does not load board rows for a non-member", async () => {
		const { scoped, svc } = service(null);

		await expect(svc.getBoard({ userId: 1, workspaceId: 2 })).resolves.toEqual(
			notFound,
		);
		expect(scoped.getBoardRows).not.toHaveBeenCalled();
		expect(scoped.getActivityRows).not.toHaveBeenCalled();
	});
});

describe("workspace access wiring", () => {
	it("builds the module service from deps that record activity", () => {
		expect(deps.buildDefaultWorkspaceAccessDeps).toHaveBeenCalledWith(
			recordActivity,
			undefined,
		);
		expect(workspaceAccessService).toBeDefined();
	});

	describe("after module load", () => {
		beforeEach(() => {
			deps.buildDefaultWorkspaceAccessDeps.mockClear();
			deps.buildRemoveMemberDep.mockClear();
		});

		it("injects recordActivity into the remove-member dependency", () => {
			const opts = { onRemoved: vi.fn() } as never;

			expect(createRemoveMemberDep()).toBe("remove-member-dep");
			expect(deps.buildRemoveMemberDep).toHaveBeenCalledWith(
				{},
				recordActivity,
			);
			createRemoveMemberDep(opts);
			expect(deps.buildRemoveMemberDep).toHaveBeenLastCalledWith(
				opts,
				recordActivity,
			);
		});

		it("passes remove-member options to the default deps", () => {
			const opts = { onRemoved: vi.fn() } as never;

			createDefaultWorkspaceAccessDeps(opts);

			expect(deps.buildDefaultWorkspaceAccessDeps).toHaveBeenCalledWith(
				recordActivity,
				opts,
			);
		});
	});
});
