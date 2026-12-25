// #410: the log of a running sprint records its Tasks' estimates, on every path.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimate-log.integration.test.ts

import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";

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
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { during, type Item, q } from "./subtask-harness.test-support.js";

const BASE = 2940; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra, maya, adi } = h;

let sprint: number;
let task: Item;

const makeSprint = async (number: number) =>
	(
		await q(
			`INSERT INTO tracker_sprints (project_id, number, name, start_date, end_date)
			 VALUES ($1, $2, 'S', '2026-01-01', '2099-01-01') RETURNING id`,
			[h.project, number],
		)
	)[0].id as number;
const ok = async (sent: Promise<request.Response>) => {
	const res = await sent;
	expect(res.body?.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res;
};
const manage = (path: string, body: object) => {
	h.as(maya);
	return h.post(path, body);
};
const start = () =>
	ok(manage(`/tracker/sprints/${sprint}/start`, { version: 1 }));
const end = () =>
	manage(`/tracker/sprints/${sprint}/end`, {
		version: 2,
		moveTo: null,
		tasks: [],
	});
const patch = (path: string, body: object, as = maya) => {
	h.as(as);
	return ok(h.patch(path, body));
};
const remove = (path: string, as = maya) => {
	h.as(as);
	return ok(request(h.app).delete(h.at(path)));
};
/** [kind, minutes, missing, actor] of the sprint's rows that have an estimate. */
const log = async (id = sprint) =>
	(
		await q(
			`SELECT kind, estimate_minutes, estimate_missing, actor_id
			 FROM tracker_sprint_events
			 WHERE sprint_id = $1 AND estimate_missing IS NOT NULL ORDER BY id`,
			[id],
		)
	).map((row) => Object.values(row));
/** The rows that `change` adds. */
const added = async (change: () => Promise<unknown>) => {
	const before = (await log()).length;
	await change();
	return (await log()).slice(before);
};
const save = (item: { id: number }, user: typeof budi, minutes: number) =>
	[
		`INSERT INTO card_time_estimates (card_id, user_id, minutes)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (card_id, user_id) DO UPDATE SET minutes = $3`,
		[item.id, user.id, minutes],
	] as [string, unknown[]];
const NOW = "SET CONSTRAINTS ALL IMMEDIATE";

describe.runIf(process.env.RUN_INTEGRATION)(
	"estimates in a sprint's log",
	() => {
		beforeEach(async () => {
			await h.reset();
			await q(
				"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
				[h.project],
			);
			sprint = await makeSprint(1);
			task = await h.task("Task", { projectId: h.project, sprintId: sprint });
			await h.assign(task, budi, citra);
			mockPublishEvent.mockReset().mockResolvedValue(undefined);
		});
		afterAll(async () => {
			await dropCollabWorkspaces(BASE);
			await q("DELETE FROM users WHERE id = ANY($1)", [
				[budi, citra, maya, adi].map(({ id }) => id),
			]);
			await pool.end();
		});

		it("keeps each Task's estimate as the sprint starts (E6.1)", async () => {
			const zero = await h.task("Zero", {
				projectId: h.project,
				sprintId: sprint,
			});
			await h.assign(zero, budi);
			await h.part(zero, budi, 0);
			await h.task("Nobody", { projectId: h.project, sprintId: sprint });
			await h.part(task, budi, 90);
			expect(await log()).toEqual([]);
			await start();
			expect(await log()).toEqual([
				["in_scope", 90, 1, maya.id],
				["in_scope", 0, 0, maya.id],
				["in_scope", null, 1, maya.id],
			]);
		});

		it("keeps the estimate of a Task that joins, with who the change assigns (E6.1)", async () => {
			const loose = await h.task("Loose");
			await h.assign(loose, budi);
			await h.part(loose, budi, 45);
			await start();
			expect(
				await added(() =>
					patch(`/work-items/${loose.key}/sprint`, {
						version: loose.version,
						sprintId: sprint,
					}),
				),
			).toEqual([["added", 45, 0, maya.id]]);
			expect(
				await added(() =>
					h.task("New", {
						projectId: h.project,
						sprintId: sprint,
						assigneeIds: [budi.id, citra.id, adi.id],
					}),
				),
			).toEqual([["added", null, 3, maya.id]]);
			// Leaving and coming back joins with the estimate of that moment.
			const { version } = await h.item(loose.key);
			await patch(`/work-items/${loose.key}/sprint`, {
				version,
				sprintId: null,
			});
			expect(await added(() => h.part(loose, budi, 60, 45))).toEqual([]);
			expect(
				await added(() =>
					patch(`/work-items/${loose.key}/sprint`, {
						version: version + 1,
						sprintId: sprint,
					}),
				),
			).toEqual([["added", 60, 0, maya.id]]);
		});

		it("follows parts, dividing and people, with who did it (E6.2)", async () => {
			await start();
			expect(await added(() => h.part(task, budi, 90))).toEqual([
				["estimated", 90, 1, budi.id],
			]);
			expect(await added(() => h.part(task, budi, null, 90))).toEqual([
				["estimated", null, 2, budi.id],
			]);
			h.as(maya);
			const { token } = await h.estimate(task);
			expect(
				await added(() => ok(h.divide(task, { minutes: 121, token }))),
			).toEqual([["estimated", 121, 0, maya.id]]);
			const people = (...ids: number[]) =>
				patch(`/cards/${task.id}`, { assigneeIds: ids }, adi);
			expect(await added(() => people(budi.id, citra.id, maya.id))).toEqual([
				["estimated", 121, 1, adi.id],
			]);
			expect(await added(() => people(budi.id))).toEqual([
				["estimated", 61, 0, adi.id],
			]);
		});

		it("follows a person that a signable column assigns", async () => {
			const column = await h.insertColumn("Sign");
			await q(
				"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
				[column, adi.id],
			);
			await start();
			h.as(citra);
			expect(
				await added(() =>
					ok(
						h.post(`/cards/${task.id}/move`, { toColumnId: column, index: 0 }),
					),
				),
			).toEqual([["estimated", null, 3, citra.id]]);
		});

		it("follows a member who is removed, by whoever removed them", async () => {
			await h.part(task, budi, 90);
			await h.part(task, citra, 30);
			await start();
			expect(await added(() => remove(`/members/${citra.id}`, adi))).toEqual([
				["estimated", 90, 0, adi.id],
			]);
		});

		it("follows the switch and all that its Subtasks go through (E6.2)", async () => {
			await h.part(task, budi, 90);
			await h.insertColumn("Done", { role: "todo", isDone: true });
			const first = await h.subtask(task.key, "First");
			await start();
			h.as(maya);
			const { token } = await h.estimate(task);
			expect(
				await added(() => ok(h.putSource(task, { source: "subtasks", token }))),
			).toEqual([["estimated", null, 1, maya.id]]);
			const assign = (item: Item, ...ids: number[]) =>
				patch(`/cards/${item.id}`, { assigneeIds: ids });
			expect(await added(() => assign(first, budi.id))).toEqual([]);
			expect(await added(() => h.part(first, budi, 60))).toEqual([
				["estimated", 60, 0, budi.id],
			]);
			h.as(adi);
			let second!: Item;
			expect(
				await added(async () => {
					second = await h.subtask(task.key, "Second");
				}),
			).toEqual([["estimated", 60, 1, adi.id]]);
			await assign(second, citra.id);
			expect(await added(() => h.part(second, citra, 15))).toEqual([
				["estimated", 75, 0, citra.id],
			]);
			const status = async (slot: string) =>
				patch(`/work-items/${second.key}`, {
					statusId: await h.statusId(slot),
				});
			expect(await added(() => status("canceled"))).toEqual([
				["estimated", 60, 0, maya.id],
			]);
			expect(await added(() => status("backlog"))).toEqual([
				["estimated", 75, 0, maya.id],
			]);
			expect(await added(() => status("done"))).toEqual([]);
			expect(await added(() => assign(second))).toEqual([
				["estimated", 60, 1, maya.id],
			]);
			expect(await added(() => remove(`/cards/${second.id}`, adi))).toEqual([
				["estimated", 60, 0, adi.id],
			]);
			// No route deletes one for good; a script may.
			expect(
				await added(() => q("DELETE FROM cards WHERE id = $1", [first.id])),
			).toEqual([["estimated", null, 1, null]]);
		});

		it("follows a Subtask that goes with its column", async () => {
			const column = await h.insertColumn("Doing");
			const child = await h.subtask(task.key);
			await h.assign(child, budi);
			await h.part(child, budi, 60);
			await h.setSource(task, "subtasks");
			await ok(
				h.post(`/cards/${child.id}/move`, { toColumnId: column, index: 0 }),
			);
			await start();
			expect(
				await added(() => {
					h.as(adi);
					return ok(deleteColumnAndCards(h.app, h.at(`/columns/${column}`)));
				}),
			).toEqual([["estimated", null, 1, adi.id]]);
		});

		it("writes nothing when the estimate stays, or the sprint does not run", async () => {
			const child = await h.subtask(task.key);
			await h.assign(child, budi);
			await h.part(task, budi, 90);
			await h.part(task, citra, 30);
			expect(await log()).toEqual([]);
			await start();
			expect(
				await added(async () => {
					await h.part(task, budi, 90, 90);
					await h.part(child, budi, 500);
					await patch(`/cards/${task.id}`, { title: "Renamed" });
					// 90 and 30 become 60 and 60: the sum stays.
					h.as(maya);
					const { token } = await h.estimate(task);
					await ok(h.divide(task, { minutes: 120, token }));
				}),
			).toEqual([]);
			await ok(end());
			expect(await added(() => h.part(task, budi, 1, 60))).toEqual([]);
		});

		it("goes on while the project has estimates off (E1.2)", async () => {
			await h.part(task, budi, 90);
			await start();
			await h.setEnabled(false);
			expect(
				await added(() =>
					patch(`/cards/${task.id}`, { assigneeIds: [budi.id] }),
				),
			).toEqual([["estimated", 90, 0, maya.id]]);
		});

		describe("changes saved at the same moment", () => {
			it("ends right when a part is saved while the sprint starts", async () => {
				const res = await during(
					[save(task, budi, 90)],
					() => manage(`/tracker/sprints/${sprint}/start`, { version: 1 }),
					{ waits: false },
				);
				expect(res.status).toBe(200);
				expect((await log()).at(-1)?.slice(1, 3)).toEqual([90, 1]);
			});

			it("ends right when a part is saved while the Task joins", async () => {
				const loose = await h.task("Loose");
				await h.assign(loose, budi);
				await start();
				const res = await during(
					[save(loose, budi, 45)],
					() =>
						h.patch(`/work-items/${loose.key}/sprint`, {
							version: loose.version,
							sprintId: sprint,
						}),
					{ waits: false },
				);
				expect(res.status).toBe(200);
				expect((await log()).at(-1)?.slice(1, 3)).toEqual([45, 0]);
			});

			it("adds up two Subtasks that change at once", async () => {
				const [a, b] = [await h.subtask(task.key), await h.subtask(task.key)];
				await h.assign(a, budi);
				await h.assign(b, citra);
				await h.setSource(task, "subtasks");
				await start();
				// Holds its lock already, so the other one has to wait for the commit.
				await during([save(a, budi, 60), [NOW, []]], async () => {
					await q(...save(b, citra, 15));
					return {} as request.Response;
				});
				expect((await log()).map((row) => row.slice(0, 3))).toEqual([
					["in_scope", null, 2],
					["estimated", 60, 1],
					["estimated", 75, 0],
				]);
			});

			it.each([
				["before", [] as [string, unknown[]][]],
				["after", [[NOW, []]] as [string, unknown[]][]],
			])("keeps the outcome when a part is saved as the sprint ends, logged %s it", async (_name, now) => {
				await start();
				const res = await during([save(task, budi, 90), ...now], end, {
					waits: false,
				});
				expect(res.body.error).toBeUndefined();
				expect(res.status).toBe(200);
				h.as(budi);
				const history = await h.get(`/tracker/sprints/${sprint}/history`);
				expect(history.body.tasks).toMatchObject([
					{ id: task.id, title: "Task", fromStart: true, outcome: "moved_on" },
				]);
			});
		});

		it("does not stand in the way of deleting for good", async () => {
			await h.subtask(task.key);
			await h.part(task, budi, 90);
			await start();
			await q("DELETE FROM card_events WHERE actor_id = $1", [budi.id]);
			expect(
				await added(() => q("DELETE FROM users WHERE id = $1", [budi.id])),
			).toEqual([["estimated", null, 1, null]]);
			await q("DELETE FROM cards WHERE parent_id = $1 OR id = $1", [task.id]);
			await h.task("Other", { projectId: h.project, sprintId: sprint });
			await q("DELETE FROM workspaces WHERE id = $1", [h.fx.workspaceId]);
		});

		it("remembers whether estimates were on while the sprint ran (E6.3)", async () => {
			const used = async () =>
				(
					await q("SELECT estimates_used FROM tracker_sprints WHERE id = $1", [
						sprint,
					])
				)[0].estimates_used;
			const turn = async (on: boolean) => {
				const [{ version }] = await q(
					"SELECT version FROM tracker_projects WHERE id = $1",
					[h.project],
				);
				await patch(`/tracker/projects/${h.project}/settings`, {
					version,
					timeEstimatesEnabled: on,
				});
			};
			const next = await makeSprint(2);
			expect(await used()).toBe(false);
			await turn(false);
			await start();
			expect(await used()).toBe(false);
			await turn(true);
			expect(await used()).toBe(true);
			await turn(false);
			expect(await used()).toBe(true);
			await ok(end());
			await turn(true);
			sprint = next;
			expect(await used()).toBe(false);
			await start();
			expect(await used()).toBe(true);
		});
	},
);
