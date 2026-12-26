// #557: what changes while a restore runs, and the checks a changed world sets
// off. A refused or unconfirmed restore writes nothing.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-restore-race.integration.test.ts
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

import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55760;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

type Ref = { id: number; key: string };

async function remove(item: Ref, body: object = {}) {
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

const restore = (item: Ref, body: object = {}) =>
	h.post(`/trash/${item.key}/restore`, body);

/** Held as every write of the workspace holds it, so that a restore waits. */
const writing = (): [string, unknown[]] => [
	"SELECT 1 FROM workspaces WHERE id = $1 FOR KEY SHARE",
	[h.fx.workspaceId],
];

/** Restores while `sql` is uncommitted; the card must still be in Trash. */
async function raced(
	item: Ref,
	sql: [string, unknown[]][],
	expected: object,
	body: object = {},
) {
	const res = await during([writing(), ...sql], () => restore(item, body));
	expect(res.body).toMatchObject(expected);
	expect(res.status).toBe(409);
	expect((await h.stored(item.id)).deleted_at).not.toBeNull();
	return res.body;
}

const lines = (body: {
	restore: { groups: { title: string; rows: string[] }[] };
}) => Object.fromEntries(body.restore.groups.map((g) => [g.title, g.rows]));

/** The preview of a restore that asks first. */
async function preview(item: Ref) {
	const res = await restore(item);
	expect(res.body).toMatchObject({ code: "restore" });
	return { token: res.body.restore.token as string, rows: lines(res.body) };
}

describe.skipIf(!process.env.RUN_INTEGRATION)("restore under change", () => {
	it("refuses a column that fills up while it waits", async () => {
		const task = await h.task("Task");
		const column = (await h.stored(task.id)).column_id!;
		await remove(task);
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [column]);
		await raced(
			task,
			[
				[
					`INSERT INTO cards (workspace_id, column_id, title, position,
					   status_id, key_number)
					 SELECT workspace_id, column_id, 'Raced', 5000, status_id, 9200
					 FROM cards WHERE id = $1`,
					[task.id],
				],
			],
			{ code: "wip_limit_reached" },
		);
	});

	it("asks again about a phase deleted after its preview", async () => {
		const phase = await m.phase("Beta");
		const task = await h.task("Task");
		await q("UPDATE cards SET phase_id = $2 WHERE id = $1", [task.id, phase]);
		await remove(task);
		const body = await raced(
			task,
			[["UPDATE tracker_phases SET deleted_at = now() WHERE id = $1", [phase]]],
			{ code: "restore" },
		);
		expect(lines(body)["Not brought back"]).toEqual(["Phase: Beta"]);
	});

	it("asks about a project deleted while it waits", async () => {
		const task = await h.task("Task");
		await remove(task);
		const body = await raced(
			task,
			[
				[
					"UPDATE tracker_projects SET deleted_at = now() WHERE id = $1",
					[h.project],
				],
			],
			{ code: "restore" },
		);
		expect(lines(body)["Not brought back"]).toEqual(["Project: Launch"]);
	});

	it("asks about a link that would close a cycle made meanwhile", async () => {
		const [a, b, c] = [await h.task("A"), await h.task("B"), await h.task("C")];
		await m.link(a, b);
		await m.link(b, c);
		await remove(b);
		const body = await raced(
			b,
			[
				[
					`INSERT INTO tracker_dependencies
					   (predecessor_id, successor_id, project_id) VALUES ($1, $2, $3)`,
					[c.id, a.id, h.project],
				],
			],
			{ code: "restore" },
		);
		expect(lines(body)["Not brought back"]).toHaveLength(1);
	});

	it("refuses a group that lost a part while it waits", async () => {
		const task = await h.task("Task");
		const sub = await h.subtask(task.key, "Sub");
		await remove(task, { children: "delete" });
		await raced(
			task,
			[
				["UPDATE cards SET deleted_at = NULL WHERE id = $1", [task.id]],
				["UPDATE cards SET deleted_at = now() WHERE id = $1", [task.id]],
				[
					`UPDATE cards SET delete_group = gen_random_uuid()
					 WHERE id = $1`,
					[sub.id],
				],
			],
			{ code: "version_conflict", error: "Trash changed. Try again." },
			{ group: true },
		);
		expect((await h.stored(sub.id)).deleted_at).not.toBeNull();
	});

	it("drops a link whose other end left the project", async () => {
		const other = await h.insertProject("Other");
		const [a, b] = [await h.task("A"), await h.task("B")];
		await m.link(a, b);
		await remove(b);
		await q("DELETE FROM tracker_dependencies WHERE predecessor_id = $1", [
			a.id,
		]);
		await q("UPDATE cards SET project_id = $2 WHERE id = $1", [a.id, other]);
		await m.link(a, b);
		const { token, rows } = await preview(b);
		expect(rows["Not brought back"]).toEqual([
			`Dependency: ${a.key} A no longer blocks ${b.key} B`,
		]);
		expect((await restore(b, { confirm: token })).status).toBe(200);
		expect(await m.links()).toEqual([]);
	});

	it("refuses a completed card when no Done column is left", async () => {
		const done = await h.insertColumn("Done", { isDone: true, position: 3000 });
		const task = await h.task("Task");
		await h.setSlot(task.id, "done");
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [task.id, done]);
		await remove(task);
		await q(
			"UPDATE columns SET retired_at = now() WHERE is_done AND workspace_id = $1",
			[h.fx.workspaceId],
		);
		const res = await restore(task);
		expect(res.body).toMatchObject({ code: "no_done_column" });
		expect(res.status).toBe(409);
	});

	it("follows the assignee rule of the column it moves to", async () => {
		const task = await h.task("Task");
		const own = (await h.stored(task.id)).column_id!;
		await remove(task);
		const signed = await h.insertColumn("Signed", {
			role: "backlog",
			position: 1,
		});
		await q(
			`UPDATE columns SET is_signable = true, signable_assignee_id = $2
			 WHERE id = $1`,
			[signed, h.fx.member.id],
		);
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [own]);
		const { token } = await preview(task);
		expect((await restore(task, { confirm: token })).status).toBe(200);
		expect(
			await q("SELECT user_id FROM card_assignees WHERE card_id = $1", [
				task.id,
			]),
		).toEqual([{ user_id: h.fx.member.id }]);
	});

	it("says that files of an older deletion may be gone", async () => {
		const task = await h.task("Task");
		// No deletion entry carries its id, as before this change.
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [task.id]);
		const res = await restore(task);
		expect(res.body.notes).toEqual([
			"Its attachments may be gone: it was deleted before Trash kept them.",
		]);
		expect(res.status).toBe(200);
	});

	it("says that the Subtasks of an estimate stay behind", async () => {
		const task = await h.task("Task");
		await h.subtask(task.key, "Sub");
		await q("UPDATE cards SET time_source = 'subtasks' WHERE id = $1", [
			task.id,
		]);
		await remove(task, { children: "delete" });
		const { rows } = await preview(task);
		expect(rows["Not brought back"]).toEqual([
			"Subtasks its estimate came from stay in Trash",
		]);
	});

	it("gives the notifications of a restored card their source back", async () => {
		const task = await h.task("Task");
		const stays = await h.task("Stays deleted");
		for (const { id } of [task, stays]) {
			await q(
				`INSERT INTO notifications
				   (user_id, workspace_id, type, title, card_id, source_deleted)
				 VALUES ($1, $2, 'comment', 'Hi', $3, true)`,
				[h.fx.member.id, h.fx.workspaceId, id],
			);
			await remove(id === task.id ? task : stays);
		}
		expect((await restore(task)).status).toBe(200);
		expect(
			await q(
				`SELECT card_id, source_deleted FROM notifications
				 WHERE workspace_id = $1 ORDER BY card_id`,
				[h.fx.workspaceId],
			),
		).toEqual([
			{ card_id: task.id, source_deleted: false },
			{ card_id: stays.id, source_deleted: true },
		]);
	});
});
