// #410: reading an estimate and saving a part of it.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimates.integration.test.ts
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
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { type Item, q } from "./subtask-harness.test-support.js";

const BASE = 2910; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra, maya, adi } = h;
const UNKNOWN = { minutes: null, missing: 1 };

let task: Item;

/** Expects this refusal, with nothing stored or published. */
async function refuses(
	item: { key: string },
	person: typeof budi,
	body: object,
	status: number,
	expected: object = {},
) {
	const stored = () =>
		Promise.all([
			h.snapshot(),
			q("SELECT * FROM card_time_estimates ORDER BY card_id, user_id"),
		]);
	const before = await stored();
	mockPublishEvent.mockClear();
	const res = await h.put(item, person, body);
	expect(res.body).toMatchObject(expected);
	expect(res.status).toBe(status);
	expect(await stored()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

describe.runIf(process.env.RUN_INTEGRATION)("time estimates", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		task = await h.task("Checkout form");
		await h.assign(task, budi, citra);
		mockPublishEvent.mockClear();
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("a part", () => {
		it("starts unknown, and keeps zero apart from unknown", async () => {
			expect(await h.estimate(task)).toEqual({
				source: "assignees",
				minutes: null,
				missing: 2,
				canManage: false,
				canAsk: false,
				sources: {
					assignees: { minutes: null, missing: 2 },
					subtasks: UNKNOWN,
				},
				token: expect.stringMatching(/^[0-9a-f]{64}$/),
				request: null,
				people: [
					{ ...budi, minutes: null },
					{ ...citra, minutes: null },
				],
				subtasks: [],
			});
			await h.part(task, budi, 150);
			expect(await h.estimate(task)).toMatchObject({
				minutes: 150,
				missing: 1,
				people: [{ minutes: 150 }, { minutes: null }],
			});
			await h.part(task, budi, 0, 150);
			expect(await h.estimate(task)).toMatchObject({ minutes: 0, missing: 1 });
			await h.part(task, budi, null, 0);
			expect(await h.estimate(task)).toMatchObject({
				minutes: null,
				missing: 2,
			});
			expect(await h.parts(task)).toEqual([]);
		});

		it("takes 599,999 minutes at most, and whole ones", async () => {
			await h.part(task, budi, 599_999);
			for (const minutes of [-1, 600_000, 1.5, "1", undefined]) {
				await refuses(task, budi, { minutes, from: 599_999 }, 400, {
					error: "minutes must be null or whole minutes from 0 to 599999",
				});
			}
			await refuses(task, budi, { minutes: 5 }, 400, {
				error: "from must be null or whole minutes from 0 to 599999",
			});
		});

		it("refuses an old view, and keeps the first of two changes", async () => {
			await h.part(task, budi, 60);
			await refuses(task, budi, { minutes: 90, from: null }, 409, {
				code: "estimate_changed",
			});
			const both = await Promise.all(
				[90, 120].map((minutes) => h.put(task, budi, { minutes, from: 60 })),
			);
			expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
			const winner = both.find(({ status }) => status === 200)!;
			expect((await h.estimate(task)).minutes).toBe(winner.body.minutes);
		});

		it("lets two assignees save at once, on one version of the task", async () => {
			const { version } = await h.stored(task.id);
			h.as(maya);
			const both = await Promise.all([
				h.put(task, budi, { minutes: 60, from: null }),
				h.put(task, citra, { minutes: 30, from: null }),
			]);
			expect(both.map(({ status }) => status)).toEqual([200, 200]);
			expect(await h.estimate(task)).toMatchObject({ minutes: 90, missing: 0 });
			expect((await h.stored(task.id)).version).toBe(version);
		});

		it("does nothing for the value that is there", async () => {
			await h.part(task, budi, 60);
			const before = await h.snapshot();
			mockPublishEvent.mockClear();
			await h.part(task, budi, 60, 60);
			expect(await h.snapshot()).toEqual(before);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it("goes with its person and comes back with them", async () => {
			await h.part(task, budi, 60);
			await h.unassign(task, budi);
			expect(await h.estimate(task)).toMatchObject({
				minutes: null,
				missing: 1,
				people: [{ id: citra.id }],
			});
			await h.assign(task, budi);
			expect(await h.estimate(task)).toMatchObject({ minutes: 60, missing: 1 });
			await h.unassign(task, budi);
			await h.unassign(task, citra);
			expect(await h.estimate(task)).toMatchObject(UNKNOWN);
		});
	});

	describe("who may save it", () => {
		const body = { minutes: 60, from: null };

		it("records a member's own part, and nothing for a refused one", async () => {
			expect((await h.put(task, budi, body)).status).toBe(200);
			const [last] = (await h.events(task.id)).slice(-1);
			expect(last.actor_id).toBe(budi.id);
			expect(last.payload.estimate).toEqual({
				userId: budi.id,
				name: "Budi",
				from: null,
				to: 60,
			});
			const count = (await h.events(task.id)).length;
			await refuses(task, citra, body, 403);
			await refuses(task, adi, body, 403);
			h.as(maya);
			await refuses(task, adi, body, 400);
			expect(await h.events(task.id)).toHaveLength(count);
		});

		it("refuses a member for someone else, and allows managers", async () => {
			await refuses(task, citra, body, 403, {
				error:
					"Only Owners, Admins and this project's managers can change other people's estimates.",
			});
			h.as(maya);
			expect((await h.put(task, citra, body)).status).toBe(200);
			h.as(adi);
			const changed = await h.put(task, citra, { minutes: 90, from: 60 });
			expect(changed.status).toBe(200);
			expect(changed.body.canManage).toBe(true);
			expect(
				(await h.events(task.id))
					.slice(-2)
					.map((row) => [
						row.actor_id,
						row.payload.changed,
						row.payload.estimate,
					]),
			).toEqual([
				[
					maya.id,
					["estimate"],
					{ userId: citra.id, name: "Citra", from: null, to: 60 },
				],
				[
					adi.id,
					["estimate"],
					{ userId: citra.id, name: "Citra", from: 60, to: 90 },
				],
			]);
		});

		it("refuses a person who is not an assignee, also for a manager", async () => {
			h.as(maya);
			for (const person of [maya, adi]) {
				await refuses(task, person, body, 400, {
					error: "Assign this person to the task before estimating their time.",
				});
			}
		});

		it("lets the project's manager save a part of a Subtask", async () => {
			const child = await h.subtask(task.key);
			await h.assign(child, citra);
			await refuses(child, citra, body, 403);
			h.as(maya);
			expect((await h.put(child, citra, body)).status).toBe(200);
		});
	});

	describe("where there is none", () => {
		it("hides values while the project has estimates off", async () => {
			await h.part(task, budi, 60);
			await h.setEnabled(false);
			const off = { code: "estimates_off" };
			const read = await h.get(`/work-items/${task.key}/estimate`);
			expect(read.status).toBe(409);
			expect(read.body).toMatchObject(off);
			await refuses(task, budi, { minutes: 5, from: 60 }, 409, off);
			await h.setEnabled(true);
			expect(await h.estimate(task)).toMatchObject({ minutes: 60, missing: 1 });
		});

		it("follows the project of a Task and of a Subtask's Task", async () => {
			const child = await h.subtask(task.key);
			await h.assign(child, budi);
			await h.part(task, budi, 60);
			await h.part(child, budi, 20);
			const other = await h.insertProject("Other");
			const statuses = () =>
				Promise.all(
					[task, child].map(
						async ({ key }) =>
							(await h.get(`/work-items/${key}/estimate`)).status,
					),
				);
			for (const project of [other, null]) {
				await q("UPDATE cards SET project_id = $2 WHERE id = $1", [
					task.id,
					project,
				]);
				expect(await statuses()).toEqual([409, 409]);
			}
			await q("UPDATE cards SET project_id = $2 WHERE id = $1", [
				task.id,
				other,
			]);
			await h.setEnabled(true, other);
			expect(await statuses()).toEqual([200, 200]);
			expect((await h.estimate(task)).minutes).toBe(60);
		});

		it("does not find Epics, agent-board cards and other workspaces", async () => {
			const epic = await h.epic();
			const [board] = await q(
				`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
				 VALUES ($1, $2, 'Agent') RETURNING id`,
				[h.fx.workspaceId, budi.id],
			);
			const column = await h.insertColumn("Agent column");
			const agentTask = await h.task("Agent task");
			await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
				column,
				board.id,
			]);
			await q("UPDATE cards SET column_id = $2 WHERE id = $1", [
				agentTask.id,
				column,
			]);
			for (const { key } of [epic, agentTask, { key: "CW-99999" }]) {
				expect((await h.get(`/work-items/${key}/estimate`)).status).toBe(404);
				await refuses({ key }, budi, { minutes: 5, from: null }, 404);
			}
			await q("DELETE FROM agent_boards WHERE id = $1", [board.id]);
			h.as(h.fx.outsider);
			expect((await h.get(`/work-items/${task.key}/estimate`)).status).toBe(
				404,
			);
		});
	});

	describe("a Task that adds up its Subtasks", () => {
		it("counts live Subtasks that are not canceled, and no own part", async () => {
			await h.part(task, budi, 1000);
			await h.setSource(task, "subtasks");
			expect(await h.estimate(task)).toMatchObject({
				source: "subtasks",
				...UNKNOWN,
				subtasks: [],
			});

			const [full, partly, open, canceled, deleted] = await Promise.all(
				["Full", "Partly", "Open", "Canceled", "Deleted"].map(async (title) => {
					const child = await h.subtask(task.key, title);
					await h.assign(child, budi, citra);
					return child;
				}),
			);
			for (const child of [full, canceled, deleted]) {
				await h.part(child, budi, 10);
				await h.part(child, citra, 0);
			}
			await h.part(partly, budi, 5);
			await h.setSlot(canceled.id, "canceled");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [
				deleted.id,
			]);

			const { subtasks, ...total } = await h.estimate(task);
			expect(total).toMatchObject({ minutes: 15, missing: 2 });
			expect(
				subtasks.map(({ title, minutes, missing }) => [
					title,
					minutes,
					missing,
				]),
			).toEqual(
				expect.arrayContaining([
					["Full", 10, 0],
					["Partly", 5, 1],
					["Open", null, 2],
				]),
			);
			expect(subtasks).toHaveLength(3);
			expect(subtasks.find(({ id }) => id === open.id)?.key).toBe(open.key);

			await refuses(task, budi, { minutes: 5, from: 1000 }, 409, {
				code: "adds_up_subtasks",
			});
		});
	});

	describe("live events", () => {
		const sent = () =>
			mockPublishEvent.mock.calls.map(([workspace, event]) => {
				expect(workspace).toBe(h.fx.workspaceId);
				const { type, cardId, trackerItemId, payload } = event;
				return [type, cardId ?? trackerItemId, payload];
			});

		it("tells about the item, and about the Task of a Subtask", async () => {
			await h.part(task, budi, 60);
			expect(sent()).toEqual([["card.updated", task.id, { key: task.key }]]);

			const loose = await h.unplacedTask();
			const child = await h.subtask(loose.key);
			await h.assign(loose, budi);
			await h.assign(child, budi);
			mockPublishEvent.mockClear();
			await h.part(loose, budi, 60);
			await h.part(child, budi, 60);
			expect(sent()).toEqual([
				["tracker.updated", loose.id, { key: loose.key }],
				["card.updated", child.id, { key: child.key }],
				["tracker.updated", loose.id, { key: loose.key }],
			]);
		});
	});
});
