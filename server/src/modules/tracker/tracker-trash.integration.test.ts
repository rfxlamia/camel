// #557: what Trash lists, and for whom.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-trash.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
	clearPresence: vi.fn().mockResolvedValue(undefined),
	heartbeat: vi.fn(),
	onlineUsers: vi.fn().mockResolvedValue([]),
	sseHandler: vi.fn(),
	createRealtimeHub: vi.fn(),
	initRealtime: vi.fn(),
	workspaceEventChannel: vi.fn(),
	workspacePresenceKey: vi.fn(),
	workspacePresencePattern: vi.fn(),
}));

vi.mock("../../auth.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../auth.js")>();
	return {
		...actual,
		requireAuth: (req: any, _res: any, next: any) => {
			req.user = { ...currentUser };
			next();
		},
	};
});

import request from "supertest";
import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55720;
const h = createSubtaskHarness(BASE, currentUser);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

type Entry = {
	kind: string;
	id: number;
	key: string;
	title: string;
	type: string;
	deletedAt: string;
	deletedBy: string | null;
	group: string;
	filesMayBeGone: boolean;
};

async function trash(): Promise<Entry[]> {
	const res = await h.get("/trash");
	expect(res.status).toBe(200);
	return res.body.entries;
}

async function remove(item: { id: number; key: string }, body: object = {}) {
	const send = async (extra: object) =>
		h.post(`/tracker/items/${item.key}/delete`, {
			version: (await h.stored(item.id)).version,
			...body,
			...extra,
		});
	let res = await send({});
	if (res.body.code === "deletion") {
		res = await send({ confirm: res.body.deletion.token });
	}
	expect(res.status).toBe(200);
}

const entryOf = async (id: number) =>
	(await trash()).find((entry) => entry.id === id)!;

/** A deletion as the code before #557 stored it: no group, no card named. */
async function deleteOldStyle(id: number, actorId: number, at = "now()") {
	await q("ALTER TABLE cards DISABLE TRIGGER cards_group_deletion");
	await q(`UPDATE cards SET deleted_at = ${at} WHERE id = $1`, [id]);
	await q("ALTER TABLE cards ENABLE TRIGGER cards_group_deletion");
	await q(
		`INSERT INTO card_events (workspace_id, actor_id, event_type, payload,
		   from_column_id, created_at)
		 SELECT workspace_id, $2, 'delete', jsonb_build_object('cardTitle', title),
		   column_id, deleted_at FROM cards WHERE id = $1`,
		[id, actorId],
	);
}

describe.skipIf(!process.env.RUN_INTEGRATION)("GET /trash", () => {
	it("lists every type with who, when and the group, newest first", async () => {
		const epic = await h.epic("Big");
		const task = await h.task("Task", {
			projectId: h.project,
			epicId: epic.id,
		});
		const sub = await h.subtask(task.key, "Sub");
		const loose = await h.unplacedTask("Loose");
		await h.task("Live");
		await remove(loose);
		await remove(epic, { children: "delete" });

		const entries = await trash();
		expect(entries.map((e) => e.id).sort()).toEqual(
			[epic.id, task.id, sub.id, loose.id].sort(),
		);
		expect(entries.at(-1)!.id).toBe(loose.id);
		const byId = new Map(entries.map((e) => [e.id, e]));
		expect(byId.get(task.id)).toMatchObject({
			kind: "item",
			key: task.key,
			title: "Task",
			type: "task",
			deletedBy: h.fx.member.displayName,
			filesMayBeGone: false,
		});
		expect(byId.get(epic.id)).toMatchObject({ type: "epic", title: "Big" });
		expect(byId.get(sub.id)).toMatchObject({ type: "subtask" });
		expect(byId.get(loose.id)!.deletedBy).toBe(h.fx.member.displayName);
		const group = byId.get(task.id)!.group;
		expect([byId.get(epic.id)!.group, byId.get(sub.id)!.group]).toEqual([
			group,
			group,
		]);
		expect(byId.get(loose.id)!.group).not.toBe(group);
		expect(new Date(byId.get(task.id)!.deletedAt).getTime()).toBeGreaterThan(
			Date.now() - 60_000,
		);
	});

	it("lists a deleted column's cards as one group and names them", async () => {
		await insertSpareColumns(h.fx.workspaceId);
		const a = await h.task("A");
		const b = await h.task("B");
		const res = await deleteColumnAndCards(
			h.app,
			h.at(`/columns/${(await h.stored(a.id)).column_id}`),
		);
		expect(res.status).toBe(204);
		const [first, second] = [await entryOf(a.id), await entryOf(b.id)];
		expect(first.group).toBe(second.group);
		expect(first).toMatchObject({
			deletedBy: h.fx.member.displayName,
			filesMayBeGone: false,
		});
	});

	it("leaves out what is older than 30 days, on an agent board or elsewhere", async () => {
		const old = await h.task("Old");
		const recent = await h.task("Recent");
		const agent = await h.task("Agent");
		for (const item of [old, recent, agent]) await remove(item);
		await q(
			"UPDATE cards SET deleted_at = now() - interval '31 days' WHERE id = $1",
			[old.id],
		);
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'Agent') RETURNING id`,
			[h.fx.workspaceId, h.fx.member.id],
		);
		const column = await h.insertColumn("Agent column");
		await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
			column,
			board.id,
		]);
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [
			agent.id,
			column,
		]);
		await q(
			`INSERT INTO cards (workspace_id, column_id, title, position, deleted_at,
			   status_id)
			 SELECT $1, $2, 'Foreign', 1, now(), id FROM tracker_vocabularies
			 WHERE workspace_id = $1 LIMIT 1`,
			[h.fx.foreignWorkspaceId, h.fx.foreignColumnId],
		);
		expect((await trash()).map((e) => e.title)).toEqual(["Recent"]);
	});

	it("refuses a non-member", async () => {
		Object.assign(currentUser, h.fx.outsider);
		const res = await request(h.app).get(h.at("/trash"));
		expect(res.status).toBe(404);
		expect(res.body.entries).toBeUndefined();
	});

	it("reads who deleted older items from the time of their entry", async () => {
		const one = await h.task("One");
		const two = await h.task("Two");
		const three = await h.task("Three");
		await deleteOldStyle(one.id, h.fx.member.id);
		// Two members' entries at one time: nobody can be named.
		const at = "'2099-01-01 00:00:00+00'";
		await deleteOldStyle(two.id, h.fx.member.id, at);
		await deleteOldStyle(three.id, h.fx.outsider.id, at);
		expect(await entryOf(one.id)).toMatchObject({
			deletedBy: h.fx.member.displayName,
			filesMayBeGone: true,
		});
		expect((await entryOf(one.id)).group.startsWith("at:")).toBe(true);
		expect((await entryOf(two.id)).deletedBy).toBeNull();
		expect((await entryOf(three.id)).deletedBy).toBeNull();
	});

	it("names the member of the latest deletion, by username without a name", async () => {
		const task = await h.task("Twice");
		await remove(task);
		await q("UPDATE cards SET deleted_at = NULL WHERE id = $1", [task.id]);
		await q(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
			 VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
			[h.fx.workspaceId, h.fx.outsider.id],
		);
		await q("UPDATE users SET display_name = '' WHERE id = $1", [
			h.fx.outsider.id,
		]);
		try {
			Object.assign(currentUser, h.fx.outsider);
			await remove(task as Item);
			expect((await entryOf(task.id)).deletedBy).toBe(h.fx.outsider.username);
		} finally {
			await q("UPDATE users SET display_name = $2 WHERE id = $1", [
				h.fx.outsider.id,
				h.fx.outsider.displayName,
			]);
			await q(
				"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
				[h.fx.workspaceId, h.fx.outsider.id],
			);
		}
	});
});
