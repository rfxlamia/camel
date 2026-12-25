// #556: a member converts work between Task and Subtask after a confirmed preview.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-convert.integration.test.ts
import { readFileSync } from "node:fs";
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
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3100; // Unused by the other collab-fixture suites.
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

type Group = { title: string; rows: string[] };

const send = (item: { key: string; version: number }, body: object) =>
	h.post(`/work-items/${item.key}/convert`, {
		version: item.version,
		...body,
	});

/** The preview, which must write nothing. */
async function ask(item: { key: string; version: number }, body: object) {
	const before = await m.everything();
	const res = await send(item, body);
	expect(res.body).toMatchObject({ code: "conversion" });
	expect(res.status).toBe(409);
	expect(await m.everything()).toEqual(before);
	return res.body.conversion as { token: string; groups: Group[] };
}

async function convert(item: { key: string; version: number }, body: object) {
	const preview = await ask(item, body);
	const res = await send(item, { ...body, confirm: preview.token });
	expect(res.body).toMatchObject({ converted: { key: item.key } });
	expect(res.status).toBe(200);
	return preview;
}

const rows = (preview: { groups: Group[] }, title: string) =>
	preview.groups.find((group) => group.title === title)?.rows ?? [];

const stored = (id: number) =>
	q("SELECT * FROM cards WHERE id = $1", [id]).then((r) => r[0]);

const refused = async (
	item: { key: string; version: number },
	body: object,
	status: number,
	match: object,
) => {
	const before = await m.everything();
	const res = await send(item, body);
	expect(res.body).toMatchObject(match);
	expect(res.status).toBe(status);
	expect(await m.everything()).toEqual(before);
};

/** An Epic, a phase and a running sprint on `task`. */
async function planned(task: Item) {
	const epic = await h.epic();
	const phase = await m.phase("Design");
	const sprint = await m.sprint("Sprint 1", "running");
	await q("UPDATE cards SET epic_id = $2, phase_id = $3 WHERE id = $1", [
		task.id,
		epic.id,
		phase,
	]);
	await m.putInSprint(task.id, sprint);
	return { epic, phase, sprint };
}

const sprintLog = (card: number) =>
	q(
		`SELECT kind FROM tracker_sprint_events WHERE card_id = $1
		 ORDER BY id`,
		[card],
	).then((r) => r.map((row) => row.kind));

describe.skipIf(!process.env.RUN_INTEGRATION)("Task to Subtask", () => {
	it("previews what it loses and takes, then keeps its identity", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Child");
		const other = await h.task("Blocker");
		const { epic: parentEpic } = await planned(parent);
		const phase = await m.phase("Build");
		await q("UPDATE cards SET phase_id = $2 WHERE id = $1", [task.id, phase]);
		await m.link(other, task);
		await q(
			`INSERT INTO card_comments (card_id, workspace_id, author_id, body)
			 VALUES ($1, $2, $3, 'hi')`,
			[task.id, h.fx.workspaceId, currentUser.id],
		);
		await q(
			`UPDATE cards SET started_at = '2026-01-02', done_at = NULL,
			 time_source = 'subtasks' WHERE id = $1`,
			[task.id],
		);
		const before = await stored(task.id);
		const fresh = await h.item(task.key);

		const preview = await convert(fresh, {
			to: "subtask",
			parentId: parent.id,
		});

		expect(rows(preview, "Changes")).toContain(`Parent: ${parent.key} Parent`);
		expect(rows(preview, `It takes from ${parent.key}`)).toEqual([
			"Project: Launch",
			`Epic: ${parentEpic.key} Checkout`,
			"Sprint: Sprint 1",
		]);
		expect(rows(preview, "It loses")).toEqual([
			"Phase: Build",
			`Blocked by: ${other.key} Blocker`,
		]);
		const after = await stored(task.id);
		expect(after).toMatchObject({
			item_type: "subtask",
			parent_id: parent.id,
			project_id: null,
			phase_id: null,
			epic_id: null,
			sprint_id: null,
			time_source: "assignees",
			key_number: before.key_number,
			column_id: before.column_id,
			started_at: before.started_at,
			version: before.version + 1,
		});
		expect(await m.links()).toEqual([]);
		expect(
			await q("SELECT body FROM card_comments WHERE card_id = $1", [task.id]),
		).toEqual([{ body: "hi" }]);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			h.fx.workspaceId,
			expect.objectContaining({ type: "card.updated", cardId: task.id }),
		);
	});

	it("tells an open Subtask list of its new Task", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Child");
		await convert(task, { to: "subtask", parentId: parent.id });
		expect(mockPublishEvent).toHaveBeenCalledWith(
			h.fx.workspaceId,
			expect.objectContaining({
				payload: expect.objectContaining({ parentId: parent.id }),
			}),
		);
	});

	it("drops its place in the No sprint order", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Child");
		await q("UPDATE cards SET sprint_position = 5 WHERE id = $1", [task.id]);
		await convert(task, { to: "subtask", parentId: parent.id });
		expect((await stored(task.id)).sprint_position).toBeNull();
	});

	it("refuses while it has Subtasks, unless they become Tasks", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Middle");
		const { epic, sprint } = await planned(task);
		const live = await h.subtask(task.key, "Live");
		const trashed = await h.subtask(task.key, "Gone");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [trashed.id]);
		const fresh = await h.item(task.key);
		await refused(fresh, { to: "subtask", parentId: parent.id }, 409, {
			code: "task_has_subtasks",
		});

		const preview = await convert(fresh, {
			to: "subtask",
			parentId: parent.id,
			children: "promote",
		});

		expect(rows(preview, "Subtasks that become Tasks")).toEqual([
			`${live.key} Live`,
		]);
		expect(await stored(live.id)).toMatchObject({
			item_type: "task",
			parent_id: null,
			project_id: h.project,
			epic_id: epic.id,
			sprint_id: sprint,
			phase_id: null,
		});
		expect(await stored(trashed.id)).toMatchObject({
			item_type: "task",
			parent_id: null,
			project_id: h.project,
			epic_id: epic.id,
			sprint_id: null,
		});
		expect(await sprintLog(live.id)).toContain("added");
		expect(await sprintLog(task.id)).toContain("removed");
	});

	it("refuses a parent that cannot take it, a stale view and a non-member", async () => {
		const task = await h.task("Child");
		const parent = await h.task("Parent");
		const sub = await h.subtask(parent.key);
		const elsewhere = await h.task("Elsewhere", {
			projectId: await h.insertProject("Other"),
		});
		const gone = await h.task("Gone");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
		for (const parentId of [task.id, sub.id, elsewhere.id, gone.id]) {
			await refused(task, { to: "subtask", parentId }, 400, {
				error: "Choose a Task from this task's project.",
			});
		}
		await refused(task, { to: "subtask" }, 400, {});
		await refused(task, { to: "task" }, 400, {
			error: "This conversion is not supported.",
		});
		await refused(
			{ key: task.key, version: task.version + 1 },
			{ to: "subtask", parentId: parent.id },
			409,
			{ code: "version_conflict" },
		);
		Object.assign(currentUser, h.fx.outsider);
		await refused(task, { to: "subtask", parentId: parent.id }, 404, {});
	});

	it("asks again when the preview no longer matches", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Child");
		const preview = await ask(task, { to: "subtask", parentId: parent.id });
		await q("UPDATE cards SET title = 'Renamed' WHERE id = $1", [parent.id]);
		const res = await send(task, {
			to: "subtask",
			parentId: parent.id,
			confirm: preview.token,
		});
		expect(res.body.code).toBe("conversion");
		expect(res.body.conversion.token).not.toBe(preview.token);
		expect((await stored(task.id)).item_type).toBe("task");
	});

	it("reopens a completed parent and Epic only after a yes", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Child");
		const epic = await h.epic();
		await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [
			parent.id,
			epic.id,
		]);
		await h.setSlot(parent.id, "done");
		await h.setSlot(epic.id, "done");
		// The reopened parent takes a slot of the column the card sits in.
		await q(
			`UPDATE columns SET wip_limit = 2 WHERE id =
			 (SELECT column_id FROM cards WHERE id = $1)`,
			[task.id],
		);
		const body = { to: "subtask", parentId: parent.id };
		const preview = await ask(task, body);
		const asked = await send(task, { ...body, confirm: preview.token });
		expect(asked.body.code).toBe("completed_ancestors");
		expect((await stored(task.id)).item_type).toBe("task");

		const res = await send(task, {
			...body,
			confirm: preview.token,
			reopenAncestors: asked.body.ancestors.map(
				({ id, version }: { id: number; version: number }) => ({ id, version }),
			),
		});
		expect(res.status).toBe(200);
		expect((await stored(task.id)).item_type).toBe("subtask");
		expect((await h.item(parent.key)).status.slot).not.toBe("done");
	});

	it("works for a Task without a project", async () => {
		const parent = await h.task("Parent", {});
		const task = await h.task("Child", {});
		await convert(task, { to: "subtask", parentId: parent.id });
		expect((await stored(task.id)).parent_id).toBe(parent.id);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("Subtask to Task", () => {
	it("takes its Task's project, Epic and sprint", async () => {
		const parent = await h.task("Parent");
		const { epic, sprint } = await planned(parent);
		const sub = await h.subtask(parent.key, "Sub");
		const before = await stored(sub.id);

		const preview = await convert(await h.item(sub.key), { to: "task" });

		expect(rows(preview, "Changes")).toContain(
			`Parent: none (was ${parent.key} Parent)`,
		);
		expect(rows(preview, `It takes from ${parent.key}`)).toEqual([
			"Project: Launch",
			`Epic: ${epic.key} Checkout`,
			"Sprint: Sprint 1",
		]);
		expect(await stored(sub.id)).toMatchObject({
			item_type: "task",
			parent_id: null,
			project_id: h.project,
			epic_id: epic.id,
			sprint_id: sprint,
			phase_id: null,
			column_id: before.column_id,
			position: before.position,
		});
		expect(await sprintLog(sub.id)).toEqual(["added"]);
	});

	it("says when its column goes over the limit, and still converts", async () => {
		const parent = await h.task("Parent");
		const sub = await h.subtask(parent.key);
		await q(
			`UPDATE columns SET wip_limit = 1 WHERE id =
			 (SELECT column_id FROM cards WHERE id = $1)`,
			[sub.id],
		);
		const preview = await convert(await h.item(sub.key), { to: "task" });
		expect(rows(preview, "Note").join(" ")).toMatch(/limit/);
	});

	it("says nothing about a retired column that the card sits on", async () => {
		const parent = await h.task("Parent");
		const sub = await h.subtask(parent.key);
		const other = await h.task("Other");
		const old = await h.insertColumn("Old", { role: "todo", position: 2500 });
		await q("UPDATE cards SET column_id = $2 WHERE id = ANY($1::int[])", [
			[sub.id, other.id],
			old,
		]);
		await q(
			"UPDATE columns SET wip_limit = 1, retired_at = now() WHERE id = $1",
			[old],
		);

		const preview = await convert(await h.item(sub.key), { to: "task" });

		expect(rows(preview, "Changes")).toContain("No column (stays)");
		expect(rows(preview, "Note")).toEqual([]);
		expect((await stored(sub.id)).column_id).toBe(old);
	});

	it("changes the logged estimate of the Task it leaves", async () => {
		const parent = await h.task("Parent");
		await q(
			`UPDATE tracker_projects SET time_estimates_enabled = true
			 WHERE id = $1`,
			[h.project],
		);
		const sub = await h.subtask(parent.key);
		await q("UPDATE cards SET time_source = 'subtasks' WHERE id = $1", [
			parent.id,
		]);
		const sprint = await m.sprint("Sprint 1", "running");
		await m.putInSprint(parent.id, sprint);
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			sub.id,
			currentUser.id,
		]);
		await q(
			`INSERT INTO card_time_estimates (card_id, user_id, minutes)
			 VALUES ($1, $2, 60)`,
			[sub.id, currentUser.id],
		);
		const logged = () =>
			q(
				`SELECT estimate_minutes, estimate_missing FROM tracker_sprint_events
				 WHERE card_id = $1 AND estimate_missing IS NOT NULL ORDER BY id`,
				[parent.id],
			);
		const before = await logged();
		expect(before.at(-1)).toEqual({
			estimate_minutes: 60,
			estimate_missing: 0,
		});

		const preview = await convert(await h.item(sub.key), { to: "task" });

		expect(rows(preview, "Estimates").join(" ")).toContain(parent.key);
		expect((await logged()).slice(before.length)).toEqual([
			{ estimate_minutes: null, estimate_missing: 1 },
		]);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("what a conversion keeps", () => {
	const current = async (id: number) => {
		const row = await stored(id);
		return { key: `CW-${row.key_number}`, version: row.version };
	};

	it("keeps attachments, comments, estimates and history through a chain", async () => {
		await q(
			`UPDATE tracker_projects SET time_estimates_enabled = true
			 WHERE id = $1`,
			[h.project],
		);
		const parent = await h.task("Parent");
		const task = await h.task("Task");
		const id = task.id;
		await q(
			"UPDATE cards SET started_at = '2026-01-05T00:00:00Z' WHERE id = $1",
			[id],
		);
		await q(
			`INSERT INTO attachments (card_id, mime_type, thumbnail_path,
			 original_path, thumbnail_size_bytes, original_size_bytes)
			 VALUES ($1, 'image/png', 't.png', 'o.png', 1, 1)`,
			[id],
		);
		await q(
			`INSERT INTO card_comments (card_id, workspace_id, author_id, body)
			 SELECT id, workspace_id, $2, 'Hello' FROM cards WHERE id = $1`,
			[id, currentUser.id],
		);
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			id,
			currentUser.id,
		]);
		await q(
			`INSERT INTO card_time_estimates (card_id, user_id, minutes)
			 VALUES ($1, $2, 60)`,
			[id, currentUser.id],
		);
		const rowsOf = async () => ({
			attachments: await q("SELECT * FROM attachments WHERE card_id = $1", [
				id,
			]),
			comments: await q("SELECT * FROM card_comments WHERE card_id = $1", [id]),
			estimates: await q(
				"SELECT * FROM card_time_estimates WHERE card_id = $1",
				[id],
			),
		});
		const history = () =>
			q("SELECT * FROM card_events WHERE card_id = $1 ORDER BY id", [id]);
		const before = await rowsOf();
		const { started_at, key_number } = await stored(id);

		const steps: (() => object)[] = [
			() => ({ to: "subtask", parentId: parent.id }),
			() => ({ to: "task" }),
			() => ({ to: "epic" }),
			() => ({ to: "task" }),
		];
		for (const step of steps) {
			const events = await history();
			const preview = await convert(await current(id), step());
			expect(rows(preview, "Estimates").join(" ")).toContain("1h");
			expect(await rowsOf()).toEqual(before);
			expect(await stored(id)).toMatchObject({ key_number, started_at });
			expect((await history()).slice(0, events.length)).toEqual(events);
		}
	});

	it("keeps done_at of a Done Task through Subtask and back", async () => {
		await h.insertColumn("Done", {
			isDone: true,
			role: null as never,
			position: 3000,
		});
		const parent = await h.task("Parent");
		const task = await h.task("Task");
		const res = await h.patch(`/work-items/${task.key}`, {
			version: task.version,
			statusId: await h.statusId("done"),
		});
		expect(res.status).toBe(200);
		const { done_at } = await stored(task.id);
		expect(done_at).not.toBeNull();

		await convert(await current(task.id), {
			to: "subtask",
			parentId: parent.id,
		});
		expect((await stored(task.id)).done_at).toEqual(done_at);
		await convert(await current(task.id), { to: "task" });
		expect((await stored(task.id)).done_at).toEqual(done_at);
	});

	it("leaves an ended sprint behind and its history unchanged", async () => {
		const parent = await h.task("Parent");
		const sub = await h.subtask(parent.key);
		const sprint = await m.sprint("Sprint 1", "running");
		await m.putInSprint(parent.id, sprint);
		await q("UPDATE tracker_sprints SET ended_at = now() WHERE id = $1", [
			sprint,
		]);
		const log = () =>
			q(
				"SELECT * FROM tracker_sprint_events WHERE sprint_id = $1 ORDER BY id",
				[sprint],
			);
		const before = await log();

		await convert(await current(sub.id), { to: "task" });

		expect((await stored(sub.id)).sprint_id).toBeNull();
		expect(await log()).toEqual(before);
	});

	it("reopens a Done Epic when a Subtask becomes its Task", async () => {
		const parent = await h.task("Parent");
		const epic = await h.epic();
		await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [
			parent.id,
			epic.id,
		]);
		const sub = await h.subtask(parent.key);
		await h.setSlot(parent.id, "canceled");
		await h.setSlot(epic.id, "done");
		const body = { to: "task" };
		const item = await current(sub.id);
		const preview = await ask(item, body);

		const asked = await send(item, { ...body, confirm: preview.token });
		expect(asked.body).toMatchObject({
			code: "completed_ancestors",
			ancestors: [{ id: epic.id }],
		});
		expect((await stored(sub.id)).item_type).toBe("subtask");

		const res = await send(item, {
			...body,
			confirm: preview.token,
			reopenAncestors: asked.body.ancestors.map(
				({ id, version }: { id: number; version: number }) => ({ id, version }),
			),
		});
		expect(res.status).toBe(200);
		expect(await stored(sub.id)).toMatchObject({
			item_type: "task",
			epic_id: epic.id,
		});
		expect((await stored(epic.id)).status_id).not.toBe(
			await h.statusId("done"),
		);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("the schema guard", () => {
	const direct = async (statements: [string, unknown[]][]) => {
		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			for (const [text, params] of statements) await client.query(text, params);
			await client.query("COMMIT");
		} finally {
			await client.query("ROLLBACK").catch(() => undefined);
			client.release();
		}
	};
	const permit = (ids: number[]): [string, unknown[]] => [
		"SELECT set_config('camel.convert_cards', $1, true)",
		[ids.join(",")],
	];
	const toSubtask = (id: number, parent: number): [string, unknown[]] => [
		`UPDATE cards SET item_type = 'subtask', parent_id = $2, project_id = NULL
		 WHERE id = $1`,
		[id, parent],
	];

	it("refuses a direct change of type or parent", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Task");
		const sub = await h.subtask(parent.key);
		const other = await h.task("Other");
		// An earlier transaction of the connection had set, then left, the list.
		await direct([permit([task.id])]);
		for (const statements of [
			[toSubtask(task.id, parent.id)],
			[permit([other.id]), toSubtask(task.id, parent.id)],
			[["UPDATE cards SET parent_id = $2 WHERE id = $1", [sub.id, other.id]]],
			[
				[
					"UPDATE cards SET item_type = 'epic', column_id = NULL WHERE id = $1",
					[task.id],
				],
			],
		] as [string, unknown[]][][]) {
			await expect(direct(statements)).rejects.toMatchObject({
				constraint: expect.stringMatching(/cards_(item_type|parent)_fixed/),
			});
		}
		await direct([permit([task.id]), toSubtask(task.id, parent.id)]);
		expect((await stored(task.id)).parent_id).toBe(parent.id);
	});

	it("checks at commit what still points at a listed card", async () => {
		const parent = await h.task("Parent");
		const task = await h.task("Task");
		await h.subtask(task.key);
		await expect(
			direct([permit([task.id]), toSubtask(task.id, parent.id)]),
		).rejects.toMatchObject({ constraint: "cards_convert_references" });
		const linked = await h.task("Linked");
		await m.link(linked, parent);
		await expect(
			direct([permit([linked.id]), toSubtask(linked.id, parent.id)]),
		).rejects.toMatchObject({ constraint: "cards_convert_references" });
	});

	it("keeps an agent-board card fixed even when listed", async () => {
		const task = await h.task("Task");
		const parent = await h.task("Parent");
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'Agents') RETURNING id`,
			[h.fx.workspaceId, currentUser.id],
		);
		const column = await h.insertColumn("Agent");
		await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
			column,
			board.id,
		]);
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [task.id, column]);
		await expect(
			direct([permit([task.id]), toSubtask(task.id, parent.id)]),
		).rejects.toMatchObject({ constraint: "cards_item_type_fixed" });
		await refused(task, { to: "subtask", parentId: parent.id }, 400, {
			error: "Cards of an agent board cannot be converted.",
		});
	});

	it("can be applied again", async () => {
		await pool.query(
			readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8"),
		);
	});
});
