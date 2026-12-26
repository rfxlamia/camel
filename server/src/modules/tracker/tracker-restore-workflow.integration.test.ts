// #557 with #472: a restore only uses the columns of the card's effective
// workflow, whatever happened to them while it was in Trash.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-restore-workflow.integration.test.ts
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
import { insertProjectColumns } from "../../lib/project-workflow.test-support.js";
import { createSubtaskHarness, q } from "./subtask-harness.test-support.js";

const BASE = 55750;
const h = createSubtaskHarness(BASE, currentUser);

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
	expect(res.body, JSON.stringify(res.body)).not.toHaveProperty("error");
	expect(res.status).toBe(200);
}

/** Restores, confirming the preview if there is one; returns its changes. */
async function restore(item: Ref, body: object = {}) {
	const send = (extra: object) =>
		h.post(`/trash/${item.key}/restore`, { ...body, ...extra });
	let res = await send({});
	let changes: string[] = [];
	if (res.body.code === "restore") {
		const { token, groups } = res.body.restore as {
			token: string;
			groups: { title: string; rows: string[] }[];
		};
		changes = groups.find((g) => g.title === "Changes")?.rows ?? [];
		res = await send({ confirm: token });
	}
	expect(res.body, JSON.stringify(res.body)).toHaveProperty("restored");
	expect(res.status).toBe(200);
	return changes;
}

const columnOf = async (id: number) => (await h.stored(id)).column_id;

const move = (id: number, columnId: number) =>
	q("UPDATE cards SET column_id = $2 WHERE id = $1", [id, columnId]);

/** The project's own `[backlog, working]` columns. */
const ownColumns = () =>
	insertProjectColumns(h.fx.workspaceId, h.project, [
		{ title: "Inbox", role: "backlog" },
		{ title: "Working" },
	]);

const retire = (...ids: number[]) =>
	q("UPDATE columns SET retired_at = now() WHERE id = ANY($1)", [ids]);

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"restore into a project's workflow",
	() => {
		it("keeps the column of the project's own workflow", async () => {
			const [, working] = await ownColumns();
			const task = await h.task("Task");
			await move(task.id, working!);
			await h.setSlot(task.id, "in_progress");
			await remove(task);
			expect(await restore(task)).toEqual([]);
			expect(await columnOf(task.id)).toBe(working);
		});

		it("follows a project that gained its own columns, Subtasks too", async () => {
			const task = await h.task("Task");
			const sub = await h.subtask(task.key, "Sub");
			await remove(task, { children: "delete" });
			const [inbox] = await ownColumns();
			expect(await restore(task, { group: true })).toEqual([
				`${task.key} Column: Inbox`,
				`${sub.key} Column: Inbox`,
			]);
			expect(await columnOf(task.id)).toBe(inbox);
			expect(await columnOf(sub.id)).toBe(inbox);
		});

		it("puts a Subtask of a live Task in the Task's workflow", async () => {
			const task = await h.task("Task");
			const sub = await h.subtask(task.key, "Sub");
			await remove(sub);
			const [inbox] = await ownColumns();
			await move(task.id, inbox!);
			expect(await restore(sub)).toEqual(["Column: Inbox"]);
			expect(await columnOf(sub.id)).toBe(inbox);
		});

		it("returns to the workspace's columns once the project lost its own", async () => {
			const spare = await h.insertColumn("Backlog", {
				role: "backlog",
				position: 1,
			});
			const own = await ownColumns();
			const task = await h.task("Task");
			const sub = await h.subtask(task.key, "Sub");
			await move(task.id, own[1]!);
			await remove(task, { children: "delete" });
			await retire(...own);
			await restore(task, { group: true });
			const [{ project_id }] = await q(
				"SELECT project_id FROM columns WHERE id = $1",
				[await columnOf(task.id)],
			);
			expect(project_id).toBeNull();
			expect(await columnOf(sub.id)).toBe(spare);
		});

		it("leaves a retired column of the project for a live one", async () => {
			const [inbox, working] = await ownColumns();
			const task = await h.task("Task");
			await move(task.id, working!);
			await remove(task);
			await retire(working!);
			// The status of "Working" has no live column: Backlog.
			const changes = await restore(task);
			expect(changes[0]).toBe("Column: Inbox");
			expect(await columnOf(task.id)).toBe(inbox);
		});

		it("places a Subtask that comes back as a Task in its old project's workflow", async () => {
			const task = await h.task("Task");
			const sub = await h.subtask(task.key, "Sub");
			await remove(task, { children: "delete" });
			await q(
				"UPDATE cards SET deleted_at = now() - interval '31 days' WHERE id = $1",
				[task.id],
			);
			const [inbox] = await ownColumns();
			expect(await restore(sub)).toEqual([
				"Comes back as a Task",
				"Column: Inbox",
			]);
			expect(await h.stored(sub.id)).toMatchObject({
				item_type: "task",
				project_id: h.project,
				column_id: inbox,
			});
		});

		it("uses the workspace's columns when the project is deleted", async () => {
			const own = await ownColumns();
			const task = await h.task("Task");
			await move(task.id, own[1]!);
			await remove(task);
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				h.project,
			]);
			await restore(task);
			const [{ project_id }] = await q(
				"SELECT project_id FROM columns WHERE id = $1",
				[await columnOf(task.id)],
			);
			expect(project_id).toBeNull();
		});
	},
);
