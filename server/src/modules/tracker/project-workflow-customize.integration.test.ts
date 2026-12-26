// #472 (AC11, R2): customizing copies the workspace columns and moves the
// project's cards to the copies without changing anything else about them.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/project-workflow-customize.integration.test.ts
import request from "supertest";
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
import { waitUntilBlockedBy } from "../../lib/activity-atomicity.test-support.js";
import {
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3340; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

let w: { backlog: number; doing: number; done: number };
let workspace: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	workspace = h.fx.workspaceId;
	await q("DELETE FROM cards WHERE workspace_id = $1", [workspace]);
	await q("UPDATE workspace_members SET role = 'owner' WHERE user_id = $1", [
		h.fx.member.id,
	]);
	w = {
		backlog: h.fx.columnId,
		doing: await h.insertColumn("Doing", { position: 2000 }),
		done: await h.insertColumn("Done", { isDone: true, position: 4000 }),
	};
	await q(
		`UPDATE columns SET status_role = 'backlog', policy = 'Triage first',
		   color = '#8d73f0', wip_limit = 9 WHERE id = $1`,
		[w.backlog],
	);
	await q(
		`UPDATE columns SET is_signable = true, signable_assignee_id = $2
		 WHERE id = $1`,
		[w.doing, h.fx.member.id],
	);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

const customize = (project = h.project) =>
	request(h.app).post(h.at(`/tracker/projects/${project}/workflow`));

async function place(item: Item, column: number, slot: string) {
	await q("UPDATE cards SET column_id = $2, status_id = $3 WHERE id = $1", [
		item.id,
		column,
		await h.statusId(slot),
	]);
}

async function task(column: number, slot: string, title = "Task") {
	const item = await h.task(title);
	await place(item, column, slot);
	return item;
}

const softDelete = (...items: { id: number }[]) =>
	q("UPDATE cards SET deleted_at = now() WHERE id = ANY($1)", [
		items.map((item) => item.id),
	]);

type Row = Record<string, unknown> & { id: number; column_id: number | null };
const cards = async () =>
	(await q("SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id", [
		workspace,
	])) as Row[];
const withoutColumn = (rows: Row[]) =>
	rows.map(({ column_id: _, ...row }) => row);
const events = () =>
	q(
		`SELECT id, card_id, from_column_id, to_column_id, event_type, payload
		 FROM card_events WHERE workspace_id = $1 ORDER BY id`,
		[workspace],
	);
const COPIED = `title, position, is_done, status_role, wip_limit, policy, color,
	is_signable, signable_assignee_id`;
const copies = (project = h.project) =>
	q(
		`SELECT id, ${COPIED} FROM columns
		 WHERE project_id = $1 AND retired_at IS NULL ORDER BY position`,
		[project],
	);
const originals = () =>
	q(
		`SELECT id, ${COPIED} FROM columns WHERE workspace_id = $1
		 AND project_id IS NULL AND board_id IS NULL AND retired_at IS NULL
		 ORDER BY position`,
		[workspace],
	);
const columnOf = async (id: number) => (await h.stored(id)).column_id;
const idByTitle = async (title: string) =>
	(await copies()).find((column) => column.title === title)!.id as number;

run("customizing a project's columns (AC11)", () => {
	it("copies every column with its settings, a gap included", async () => {
		await q("UPDATE columns SET status_role = 'todo' WHERE id = $1", [
			w.backlog,
		]);

		const res = await customize();

		expect(res.status).toBe(201);
		const made = await copies();
		const strip = (rows: Record<string, unknown>[]) =>
			rows.map(({ id: _, ...row }) => row);
		expect(strip(made)).toEqual(strip(await originals()));
		expect(made.map((column) => column.status_role)).not.toContain("backlog");
		expect(res.body.columns).toEqual(
			made.map(({ id, title }) => ({ id, title })),
		);
	});

	it("moves every card of the project and changes only its column", async () => {
		const parent = await task(w.doing, "in_progress", "Parent");
		const sub = await h.subtask(parent.key);
		await place(sub, w.done, "done");
		const goneSub = await h.subtask(parent.key, "Gone sub");
		await place(goneSub, w.backlog, "backlog");
		const gone = await task(w.done, "done", "Gone");
		await softDelete(goneSub, gone);
		const canceled = await task(w.doing, "canceled", "Canceled");
		const loose = await h.unplacedTask();
		const looseSub = await h.subtask(loose.key);
		await place(looseSub, w.doing, "in_progress");

		const elsewhere = await h.insertProject("Support");
		const other = await h.task("Other", { projectId: elsewhere });
		const free = await h.task("Free", {});
		const retired = await h.insertColumn("Old", { position: 9000 });
		const stays = await task(w.doing, "in_progress", "On a retired column");
		await q(
			"UPDATE cards SET deleted_at = now(), column_id = $2 WHERE id = $1",
			[stays.id, retired],
		);
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [retired]);
		const [sprint] = await q(
			`INSERT INTO tracker_sprints (project_id, number, name, start_date,
			   end_date, started_at)
			 VALUES ($1, 1, 'One', current_date, current_date + 7, now())
			 RETURNING id`,
			[h.project],
		);
		await q(
			"UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1",
			[parent.id, sprint.id],
		);
		const sprintLog = () =>
			q("SELECT id FROM tracker_sprint_events WHERE sprint_id = $1", [
				sprint.id,
			]);
		const before = {
			cards: await cards(),
			events: await events(),
			sprint: await sprintLog(),
		};
		mockPublishEvent.mockClear();

		expect((await customize()).status).toBe(201);

		const doing = await idByTitle("Doing");
		const done = await idByTitle("Done");
		const backlog = await idByTitle("Todo");
		const moved = new Map([
			[parent.id, doing],
			[sub.id, done],
			[goneSub.id, backlog],
			[gone.id, done],
			[canceled.id, doing],
			[looseSub.id, doing],
		]);
		const after = await cards();
		expect(withoutColumn(after)).toEqual(withoutColumn(before.cards));
		expect(after.map((row) => [row.id, row.column_id])).toEqual(
			before.cards.map((row) => [row.id, moved.get(row.id) ?? row.column_id]),
		);
		expect(await columnOf(other.id)).toBe(w.backlog);
		expect(await columnOf(free.id)).toBe(w.backlog);
		expect(await columnOf(loose.id)).toBeNull();
		expect(await columnOf(stays.id)).toBe(retired);
		expect(await sprintLog()).toEqual(before.sprint);

		const added = (await events()).slice(before.events.length);
		expect(added).toMatchObject([
			{
				card_id: null,
				event_type: "tracker_project_updated",
				payload: { projectId: h.project, columns: "customized" },
			},
		]);
		expect((await events()).slice(0, before.events.length)).toEqual(
			before.events,
		);
		expect(mockPublishEvent).toHaveBeenCalledExactlyOnceWith(workspace, {
			type: "tracker.project.updated",
			actor: expect.objectContaining({ id: h.fx.member.id }),
		});
	});

	it("is for Owners, Admins and the project's managers", async () => {
		await task(w.doing, "in_progress");
		await q("UPDATE workspace_members SET role = 'member' WHERE user_id = $1", [
			h.fx.member.id,
		]);
		const before = await h.snapshot();
		mockPublishEvent.mockClear();

		const refused = await customize();

		expect(refused.status).toBe(403);
		expect(await h.snapshot()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();

		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[h.project, workspace, h.fx.member.id],
		);
		expect((await customize()).status).toBe(201);
		expect((await customize(999_999)).status).toBe(404);
	});

	it("answers a second request with the current columns", async () => {
		const first = await customize();
		const before = await h.snapshot();

		const res = await customize();

		expect(res.status).toBe(409);
		expect(res.body).toMatchObject({
			code: "workflow_customized",
			columns: first.body.columns,
		});
		expect(await h.snapshot()).toEqual(before);
	});

	it("makes one copy for two requests at the same moment", async () => {
		const answers = await Promise.all([customize(), customize()]);

		expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
		expect(await copies()).toHaveLength(3);
	});

	it("waits for a card write that is under way, then moves that card", async () => {
		const item = await task(w.backlog, "backlog");
		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			const { rows } = await client.query("SELECT pg_backend_pid() AS pid");
			// As every card write does before it locks the card.
			await client.query(
				"SELECT id FROM workspaces WHERE id = $1 FOR KEY SHARE",
				[workspace],
			);
			await client.query("UPDATE cards SET column_id = $2 WHERE id = $1", [
				item.id,
				w.doing,
			]);
			const pending = customize().then((res) => res);
			await waitUntilBlockedBy(rows[0].pid);
			await client.query("COMMIT");
			expect((await pending).status).toBe(201);
		} finally {
			await client.query("ROLLBACK").catch(() => undefined);
			client.release();
		}
		expect(await columnOf(item.id)).toBe(await idByTitle("Doing"));
	});

	it("refuses a move to a workspace column that lost the race", async () => {
		const item = await task(w.backlog, "backlog");
		const [copy] = await q(
			`INSERT INTO columns (workspace_id, title, position, status_role)
			 VALUES ($1, 'Probe', 500, 'todo') RETURNING id`,
			[workspace],
		);

		// The customization is under way: the lock, then the project's column.
		const res = await during(
			[
				["SELECT id FROM workspaces WHERE id = $1 FOR UPDATE", [workspace]],
				[
					"UPDATE columns SET project_id = $2 WHERE id = $1",
					[copy.id, h.project],
				],
				["UPDATE cards SET column_id = $2 WHERE id = $1", [item.id, copy.id]],
			],
			() =>
				request(h.app)
					.post(h.at(`/cards/${item.id}/move`))
					.send({ toColumnId: w.doing, index: 0 })
					.then((answer) => answer),
		);

		expect(res.status).toBe(409);
		expect(res.body.code).toBe("column_outside_workflow");
		expect(await columnOf(item.id)).toBe(copy.id);
	});

	it("refuses a workspace without columns", async () => {
		await q("UPDATE columns SET retired_at = now() WHERE workspace_id = $1", [
			workspace,
		]);

		const res = await customize();

		expect(res.status).toBe(409);
		expect(res.body.code).toBe("no_workspace_columns");
		expect(await copies()).toEqual([]);
	});

	it("lets later workspace edits reach only the inheriting project", async () => {
		const own = await task(w.doing, "in_progress", "Customized");
		const elsewhere = await h.insertProject("Support");
		const inherited = await h.task("Inherited", { projectId: elsewhere });
		await place(inherited, w.doing, "in_progress");
		await customize();
		const columns = await copies();
		const ownBefore = await h.stored(own.id);

		const res = await h.patch(`/columns/${w.doing}`, {
			title: "Review",
			wipLimit: 3,
			statusRole: "todo",
		});

		expect(res.status).toBe(200);
		expect(await copies()).toEqual(columns);
		expect(await h.stored(own.id)).toEqual(ownBefore);
		expect((await h.stored(inherited.id)).status_id).toBe(
			await h.statusId("todo"),
		);
		const board = await h.get(`/board?projectId=${elsewhere}`);
		expect(
			board.body.columns.map((column: { title: string }) => column.title),
		).toEqual(["Todo", "Review", "Done"]);
	});
});

async function restore(item: { key: string }) {
	const send = (body: object) => h.post(`/trash/${item.key}/restore`, body);
	let res = await send({ group: true });
	if (res.body.code === "restore") {
		res = await send({ group: true, confirm: res.body.restore.token });
	}
	expect(res.body, JSON.stringify(res.body)).toHaveProperty("restored");
}

async function trash(item: Item, choices: { children?: "delete" } = {}) {
	const send = async (body: object) =>
		h.post(`/tracker/items/${item.key}/delete`, {
			version: (await h.stored(item.id)).version,
			...choices,
			...body,
		});
	let res = await send({});
	if (res.body.code === "deletion") {
		res = await send({ confirm: res.body.deletion.token });
	}
	expect(res.body, JSON.stringify(res.body)).not.toHaveProperty("error");
}

run("restoring after customizing", () => {
	it("puts a card deleted before into the copy of its column", async () => {
		const early = await task(w.doing, "in_progress", "Early");
		const parent = await task(w.doing, "in_progress", "Group");
		const sub = await h.subtask(parent.key);
		await place(sub, w.backlog, "backlog");
		await trash(early);
		await trash(parent, { children: "delete" });
		await customize();

		await restore(early);
		await restore(parent);

		expect(await columnOf(early.id)).toBe(await idByTitle("Doing"));
		expect(await columnOf(parent.id)).toBe(await idByTitle("Doing"));
		expect(await columnOf(sub.id)).toBe(await idByTitle("Todo"));
	});

	it("puts a card deleted after into its own column", async () => {
		const item = await task(w.done, "done");
		await customize();
		await trash(item);

		await restore(item);

		expect(await columnOf(item.id)).toBe(await idByTitle("Done"));
	});
});
