// #556: refusals hold under concurrent writes.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-convert-races.integration.test.ts
import supertest, { type Response } from "supertest";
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
import {
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3140; // Unused by the other collab-fixture suites.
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

const request = async (item: Ref, body: object, confirm?: string) =>
	h.post(`/work-items/${item.key}/convert`, {
		version: (await h.stored(item.id)).version,
		...body,
		confirm,
	});

/** The token of the preview, and the confirmed request ready to send. */
async function prepare(item: Ref, body: object) {
	const preview = await request(item, body);
	expect(preview.body).toMatchObject({ code: "conversion" });
	const version = (await h.stored(item.id)).version;
	return () =>
		h.post(`/work-items/${item.key}/convert`, {
			version,
			...body,
			confirm: preview.body.conversion.token,
		});
}

/** What no interleaving may ever leave behind. */
async function sound() {
	const broken = await q(
		`SELECT c.id, c.item_type FROM cards c
		 LEFT JOIN cards p ON p.id = c.parent_id
		 LEFT JOIN cards e ON e.id = c.epic_id
		 WHERE c.workspace_id = $1 AND (
			(c.parent_id IS NOT NULL AND p.item_type <> 'task')
			OR (c.epic_id IS NOT NULL AND e.item_type <> 'epic')
			OR (c.item_type <> 'task' AND EXISTS (
				SELECT 1 FROM tracker_dependencies d
				WHERE c.id IN (d.predecessor_id, d.successor_id))))`,
		[h.fx.workspaceId],
	);
	expect(broken).toEqual([]);
}

/** Starts both at once, a few rounds, each on fresh items. */
async function race(
	rounds: number,
	round: (n: number) => Promise<Promise<{ status: number }>[]>,
) {
	const results: number[][] = [];
	for (let n = 0; n < rounds; n++) {
		const sent = await round(n);
		const statuses = (await Promise.all(sent)).map((res) => res.status);
		expect(statuses.filter((status) => status >= 500)).toEqual([]);
		await sound();
		results.push(statuses);
	}
	return results;
}

const ok = (status: number) => status < 300;

describe.skipIf(!process.env.RUN_INTEGRATION)("conversions at once", () => {
	it("converts a card once", async () => {
		for (const [first, second] of await race(5, async (n) => {
			const parent = await h.task(`P${n}`);
			const task = await h.task(`T${n}`);
			const a = await prepare(task, { to: "subtask", parentId: parent.id });
			const b = await prepare(task, { to: "epic" });
			return [a(), b()];
		})) {
			expect([first, second].filter(ok)).toHaveLength(1);
		}
	});

	it("never makes two Subtasks of each other", async () => {
		for (const statuses of await race(5, async (n) => {
			const one = await h.task(`A${n}`);
			const two = await h.task(`B${n}`);
			const a = await prepare(one, { to: "subtask", parentId: two.id });
			const b = await prepare(two, { to: "subtask", parentId: one.id });
			return [a(), b()];
		})) {
			expect(statuses.filter(ok)).toHaveLength(1);
		}
	});

	it("never puts a Subtask under a Subtask while one is added", async () => {
		for (const statuses of await race(8, async (n) => {
			const parent = await h.task(`P${n}`);
			const task = await h.task(`T${n}`);
			const send = await prepare(task, {
				to: "subtask",
				parentId: parent.id,
			});
			return [send(), h.createSubtask(task.key, { title: "Late" })];
		})) {
			expect(statuses.filter(ok)).toHaveLength(1);
		}
	});

	it("leaves no Task in an Epic that became a Task", async () => {
		for (const [converted, created] of await race(8, async (n) => {
			const epic = await h.epic(`E${n}`);
			const send = await prepare(epic, { to: "task", children: "detach" });
			return [
				send(),
				h.post("/work-items", {
					title: "Late",
					projectId: h.project,
					epicId: epic.id,
				}),
			];
		})) {
			// A Task that got in first makes the preview out of date.
			expect([converted, created].filter(ok)).toHaveLength(1);
		}
	});

	it("leaves no dependency on a card that became an Epic", async () => {
		for (const statuses of await race(8, async (n) => {
			const task = await h.task(`T${n}`);
			const other = await h.task(`O${n}`);
			const send = await prepare(task, { to: "epic" });
			return [
				send(),
				h.post(`/tracker/projects/${h.project}/dependencies`, {
					predecessorId: other.id,
					successorId: task.id,
				}),
			];
		})) {
			expect(statuses.filter(ok)).toHaveLength(1);
		}
	});

	it("keeps a column within its WIP limit", async () => {
		const inColumn = async () =>
			(
				await q(
					`SELECT count(*)::int AS n FROM cards
					 WHERE column_id = $1 AND deleted_at IS NULL`,
					[h.fx.columnId],
				)
			)[0].n as number;
		const counts: number[] = [];
		for (const statuses of await race(8, async (n) => {
			if (n > 0) counts.push(await inColumn());
			await q("DELETE FROM cards WHERE column_id = $1", [h.fx.columnId]);
			await q("UPDATE columns SET wip_limit = NULL WHERE id = $1", [
				h.fx.columnId,
			]);
			const epic = await h.epic(`E${n}`);
			const send = await prepare(epic, { to: "task" });
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [
				h.fx.columnId,
			]);
			const create = h.post("/work-items", {
				title: "Late",
				projectId: h.project,
			});
			return [send(), create];
		})) {
			expect(statuses.filter(ok)).toHaveLength(1);
		}
		counts.push(await inColumn());
		expect(counts).toEqual(Array(8).fill(1));
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"a change after the preview",
	() => {
		/** Sends the confirmation of a preview taken before `change`. */
		async function after(
			item: Ref,
			body: object,
			change: () => Promise<unknown>,
		) {
			const send = await prepare(item, body);
			await change();
			const before = await h.snapshot();
			const res = await send();
			expect(await h.snapshot()).toEqual(before);
			return res;
		}

		it("asks again when what it lists changed", async () => {
			const task = await h.task("Task");
			const other = await h.task("Other");
			const res = await after(task, { to: "epic" }, () =>
				h.post(`/tracker/projects/${h.project}/dependencies`, {
					predecessorId: other.id,
					successorId: task.id,
				}),
			);
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("conversion");
		});

		it("refuses a parent that was deleted", async () => {
			const task = await h.task("Task");
			const parent = await h.task("Parent");
			const res = await after(
				task,
				{ to: "subtask", parentId: parent.id },
				() =>
					q("UPDATE cards SET deleted_at = now() WHERE id = $1", [parent.id]),
			);
			expect(res.status).toBe(400);
		});

		it("refuses a card that changed", async () => {
			const task = await h.task("Task");
			const res = await after(task, { to: "epic" }, () =>
				q("UPDATE cards SET version = version + 1 WHERE id = $1", [task.id]),
			);
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("version_conflict");
		});

		it("waits for a card that is being written, then decides", async () => {
			const task = await h.task("Task");
			const send = await prepare(task, { to: "epic" });
			const res = await during(
				[["UPDATE cards SET title = 'Held' WHERE id = $1", [task.id]]],
				send,
				{ waits: false },
			);
			// The title is part of what was confirmed, so it asks again.
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("conversion");
			expect((await h.stored(task.id)).item_type).toBe("task");
		});

		it("gives up without a change on a card held too long", async () => {
			const task = await h.task("Task");
			const send = await prepare(task, { to: "epic" });
			const before = await h.snapshot();
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				await client.query("UPDATE cards SET title = 'Held' WHERE id = $1", [
					task.id,
				]);
				const res = await send();
				expect(res.status).toBe(409);
				expect(res.body.code).toBe("tasks_busy");
				expect(await h.snapshot()).toEqual(before);
			} finally {
				await client.query("ROLLBACK");
				client.release();
			}
		});
	},
);

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"a List write that began while the card was a Task",
	() => {
		/** Holds the workspace, turns the card into an Epic, then commits. */
		async function meanwhileEpic(
			send: (item: { key: string }) => Promise<Response>,
		) {
			const task = await h.unplacedTask();
			const res = await during(
				[
					[
						"SELECT id FROM workspaces WHERE id = $1 FOR UPDATE",
						[h.fx.workspaceId],
					],
					[
						"SELECT set_config('camel.convert_cards', $1, true)",
						[String(task.id)],
					],
					[
						`UPDATE cards SET item_type = 'epic', time_source = 'assignees'
						 WHERE id = $1`,
						[task.id],
					],
				],
				() => send(task),
			);
			expect(res.status).toBe(404);
			expect(await h.stored(task.id)).toMatchObject({
				item_type: "epic",
				title: "Unplaced",
				deleted_at: null,
				version: task.version,
			});
		}

		it("does not set a status on the Epic", async () => {
			const done = await h.statusId("done");
			await meanwhileEpic(({ key }) =>
				h.patch(`/work-items/${key}`, { statusId: done }),
			);
		});

		it("does not edit the Epic", async () => {
			await meanwhileEpic(({ key }) =>
				h.patch(`/work-items/${key}`, { title: "Edited" }),
			);
		});

		it("does not delete the Epic", async () => {
			// `async` sends the request at once; supertest alone would wait.
			await meanwhileEpic(async ({ key }) =>
				supertest(h.app).delete(h.at(`/work-items/${key}`)),
			);
		});
	},
);
