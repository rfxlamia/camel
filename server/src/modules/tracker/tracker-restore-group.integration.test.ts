// #557: a member restores everything that was deleted together.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-restore-group.integration.test.ts
import pg from "pg";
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
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createReopeningChecks,
	createSubtaskHarness,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55740;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const r = createReopeningChecks(h, mockPublishEvent);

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
type Group = { title: string; rows: string[] };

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
	h.post(`/trash/${item.key}/restore`, { group: true, ...body });

/** The preview of a restore that asks first; nothing is written. */
async function preview(item: Ref) {
	const before = await h.snapshot();
	const res = await restore(item);
	expect(res.body.code).toBe("restore");
	expect(res.status).toBe(409);
	expect(await h.snapshot()).toEqual(before);
	const { token, groups } = res.body.restore as {
		token: string;
		groups: Group[];
	};
	const rows = Object.fromEntries(groups.map((g) => [g.title, g.rows]));
	return { token, rows };
}

const sprintEvents = () =>
	q(
		`SELECT e.sprint_id, e.card_id, e.kind FROM tracker_sprint_events AS e
		 JOIN cards AS c ON c.id = e.card_id WHERE c.workspace_id = $1 ORDER BY e.id`,
		[h.fx.workspaceId],
	);

const live = async (...items: Ref[]) =>
	Promise.all(
		items.map(async ({ id }) => (await h.stored(id)).deleted_at === null),
	);

/** Restores the group of `item`, confirming the preview when there is one. */
async function restoredGroup(item: Ref, count: number, extra: object = {}) {
	let res = await restore(item, extra);
	if (res.body.code === "restore") {
		res = await restore(item, { ...extra, confirm: res.body.restore.token });
	}
	expect(res.body, JSON.stringify(res.body)).toMatchObject({ count });
	expect(res.status).toBe(200);
}

async function tree() {
	const epic = await h.epic("Epic");
	const task = await h.task("Task", { projectId: h.project, epicId: epic.id });
	const sub = await h.subtask(task.key, "Sub");
	return { epic, task, sub };
}

describe.skipIf(!process.env.RUN_INTEGRATION)("restore a group", () => {
	it("uses the same number of reads for 250 and 1000 cards sharing a column", async () => {
		const counts: number[] = [];
		for (const size of [250, 1000]) {
			const task = await h.task("Group", { projectId: h.project });
			await q(
				`INSERT INTO cards(workspace_id,title,position,status_id,key_number,column_id,project_id)
SELECT workspace_id,'batch'||$2::text,n,status_id,$2::int*100+n,column_id,project_id FROM cards CROSS JOIN generate_series(1,$2::int-1) n WHERE id=$1`,
				[task.id, size],
			);
			const rows = await q(
				`UPDATE cards SET deleted_at=now() WHERE workspace_id=$1 AND (id=$2 OR title=$3) RETURNING id`,
				[h.fx.workspaceId, task.id, "batch" + size],
			);
			expect(rows).toHaveLength(size);
			await q(
				`INSERT INTO tracker_dependencies(predecessor_id,successor_id,project_id) SELECT id,id2,$2 FROM (SELECT id,lead(id) OVER(ORDER BY id) id2 FROM unnest($1::int[]) id) t WHERE id2 IS NOT NULL`,
				[rows.map((r) => r.id), h.project],
			);
			const spy = vi.spyOn(pg.Client.prototype, "query");
			try {
				const res = await restore(task);
				expect(res.status, JSON.stringify(res.body).slice(0, 200)).toBe(200);
				expect(res.body.count).toBe(size);
				const reads = spy.mock.calls.filter((call) => {
					const query = call[0] as unknown as string | { text: string };
					return /^\s*select\b/i.test(
						typeof query === "string" ? query : query.text,
					);
				});
				expect(reads.length).toBeGreaterThan(0);
				counts.push(reads.length);
				process.stdout.write(`restore ${size} SELECTs ${reads.length}\n`);
			} finally {
				spy.mockRestore();
			}
			expect(
				await q(
					"SELECT id FROM cards WHERE id=ANY($1::int[]) AND deleted_at IS NULL",
					[rows.map((r) => r.id)],
				),
			).toHaveLength(size);
		}
		expect(counts[1]).toBe(counts[0]);
	}, 30000);
	it("pages projects and cards together and keeps the full group count", async () => {
		const task = await h.task("First");
		await q(
			`INSERT INTO cards(workspace_id,title,position,status_id,key_number,deleted_at,delete_group)
SELECT workspace_id,'gone',n,status_id,10000+n,now(),'00000000-0000-4000-8000-000000000598'::uuid FROM cards CROSS JOIN generate_series(1,51) n WHERE id=$1`,
			[task.id],
		);
		const first = await h.get("/trash");
		expect(first.body.entries).toHaveLength(50);
		expect(first.body.hasMore).toBe(true);
		const last = await h.get("/trash?offset=50");
		expect(last.body.entries).toMatchObject([{ groupSize: 51 }]);
		expect(last.body.hasMore).toBe(false);
		expect((await h.get("/trash?offset=-1")).status).toBe(400);
		await q(
			`INSERT INTO tracker_projects(workspace_id,name,position,deleted_at,delete_group) SELECT $1,'gone'||n,n,now(),gen_random_uuid() FROM generate_series(1,50) n`,
			[h.fx.workspaceId],
		);
		const key = last.body.entries[0].key;
		expect(
			(await h.get("/trash?q=" + encodeURIComponent(key.toLowerCase()))).body
				.entries,
		).toEqual(last.body.entries);
		expect((await h.get("/trash?q=GONE50")).body.projects).toMatchObject([
			{ name: "gone50" },
		]);
		expect((await h.get("/trash?q=GONE&offset=50")).body.entries).toEqual(
			first.body.entries,
		);
		expect((await h.get("/trash?q=%25")).body.entries).toHaveLength(0);
		const projects = await h.get("/trash");
		expect(projects.body.projects).toHaveLength(50);
		expect(projects.body.entries).toHaveLength(0);
		expect(projects.body.hasMore).toBe(true);
		expect((await h.get("/trash?offset=50")).body.entries).toEqual(
			first.body.entries,
		);
	});
	it("brings back what was deleted together and nothing earlier", async () => {
		const { epic, task, sub } = await tree();
		const early = await h.subtask(task.key, "Early");
		await remove(early);
		await remove(epic, { children: "delete" });
		await restoredGroup(sub, 3);
		expect(await live(epic, task, sub, early)).toEqual([
			true,
			true,
			true,
			false,
		]);
		expect(await h.stored(task.id)).toMatchObject({ epic_id: epic.id });
		await r.keeps(() => restore(task), 404, { error: "Not found" });
		const activity = JSON.stringify((await h.get("/activity")).body);
		expect(activity).toContain('"Sub"');
		expect(activity).not.toContain("Early");
	});

	it("restores a deleted column's cards in order, or none of them", async () => {
		await insertSpareColumns(h.fx.workspaceId);
		const a = await h.task("A");
		const b = await h.task("B");
		const own = (await h.stored(a.id)).column_id!;
		const res = await deleteColumnAndCards(h.app, h.at(`/columns/${own}`));
		expect(res.status).toBe(204);
		const [target] = await q(
			`SELECT id, title FROM columns WHERE workspace_id = $1
			 AND retired_at IS NULL AND board_id IS NULL AND NOT is_done
			 AND status_role = 'backlog' ORDER BY position, id LIMIT 1`,
			[h.fx.workspaceId],
		);
		const column =
			target?.id ?? (await h.insertColumn("Spare", { role: "backlog" }));
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [column]);
		await r.keeps(() => restore(a), 409, { code: "wip_limit_reached" });
		await q("UPDATE columns SET wip_limit = NULL WHERE id = $1", [column]);
		await restoredGroup(b, 2);
		const [first, second] = [await h.stored(a.id), await h.stored(b.id)];
		expect([first.column_id, second.column_id]).toEqual([column, column]);
		expect(first.position).toBeLessThan(second.position);
	});

	it("leaves out an Epic whose project is deleted, also the one asked for", async () => {
		const { epic, task, sub } = await tree();
		await remove(epic, { children: "delete" });
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			h.project,
		]);
		const { token, rows } = await preview(epic);
		expect(rows["Not brought back"]).toContain(
			`${epic.key} stays in Trash: its project is deleted`,
		);
		const res = await restore(epic, { confirm: token });
		expect(res.body).toMatchObject({ count: 2 });
		expect(await live(epic, task, sub)).toEqual([false, true, true]);
		expect(await h.stored(task.id)).toMatchObject({
			project_id: null,
			epic_id: null,
		});
		await r.keeps(() => restore(epic), 409, { code: "epic_project_deleted" });
	});

	it("reopens every Done parent the open Subtasks come back under", async () => {
		await insertSpareColumns(h.fx.workspaceId);
		const epic = await h.epic("Epic");
		const one = await h.task("One", { projectId: h.project, epicId: epic.id });
		const two = await h.task("Two", { projectId: h.project, epicId: epic.id });
		const subs = [
			await h.subtask(one.key, "S1"),
			await h.subtask(two.key, "S2"),
		];
		await q("UPDATE cards SET deleted_at = now() WHERE id = ANY($1::int[])", [
			subs.map((s) => s.id),
		]);
		for (const item of [one, two, epic]) await h.setSlot(item.id, "done");
		const asked = await restore(subs[0]!);
		expect(asked.body.code, JSON.stringify(asked.body)).toBe(
			"completed_ancestors",
		);
		expect(asked.body.ancestors.map((a: { id: number }) => a.id)).toEqual([
			one.id,
			two.id,
			epic.id,
		]);
		await restoredGroup(subs[0]!, 2, {
			reopenAncestors: await r.refs(one, two, epic),
		});
		for (const item of [one, two, epic]) {
			expect(await r.slotOf(item.id)).not.toBe("done");
		}
	});

	it("asks for a Done Epic above a canceled Task's open Subtask", async () => {
		const { epic, task, sub } = await tree();
		await h.setSlot(task.id, "canceled");
		await remove(task, { children: "delete" });
		await h.setSlot(epic.id, "done");
		await r.asks(
			() => restore(sub),
			[{ id: epic.id, key: epic.key, title: "Epic", type: "epic" }],
		);
		await restoredGroup(sub, 2, { reopenAncestors: await r.refs(epic) });
	});

	it("groups older rows by their time and keeps past figures", async () => {
		const sprint = await m.sprint("Now", "running");
		const a = await h.task("A");
		const b = await h.task("B");
		await q(
			"UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1",
			[a.id, sprint],
		);
		await q("ALTER TABLE cards DISABLE TRIGGER cards_group_deletion");
		await q(
			`UPDATE cards SET deleted_at = now() - interval '10 days'
			 WHERE id = ANY($1::int[])`,
			[[a.id, b.id]],
		);
		await q("ALTER TABLE cards ENABLE TRIGGER cards_group_deletion");
		await q("UPDATE tracker_sprints SET ended_at = now() WHERE id = $1", [
			sprint,
		]);
		const history = await sprintEvents();
		await restoredGroup(a, 2);
		expect(await live(a, b)).toEqual([true, true]);
		expect(await sprintEvents()).toEqual(history);
		// The ten days in Trash stay absent from past weeks.
		const absences = await q(
			"SELECT left_at, returned_at FROM card_flow_absences WHERE card_id = $1",
			[a.id],
		);
		expect(absences).toHaveLength(1);
	});

	it("refuses the group while a Subtask's Task was deleted later", async () => {
		const task = await h.task("Task");
		const other = await h.task("Other");
		const sub = await h.subtask(task.key, "Sub");
		await q("UPDATE cards SET deleted_at = now() WHERE id = ANY($1::int[])", [
			[sub.id, other.id],
		]);
		await remove(task);
		await r.keeps(() => restore(other), 409, { code: "restore_task_first" });
	});
});
