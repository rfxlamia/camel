// #410: dividing an estimate equally and switching what a Task counts.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimate-manage.integration.test.ts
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
	createEstimateHarness,
	type Person,
} from "./estimate-harness.test-support.js";
import { type Item, q } from "./subtask-harness.test-support.js";

const BASE = 2920; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra, maya, adi } = h;

let task: Item;

const token = async (item: { key: string }) => (await h.estimate(item)).token;
/** Confirms what is shown now. */
const divide = async (item: Item, minutes: number) =>
	h.divide(item, { minutes, token: await token(item) });
const switchTo = async (item: Item, source: string) =>
	h.putSource(item, { source, token: await token(item) });
const minutesOf = async (item: Item) =>
	(await h.estimate(item)).people.map(({ minutes }) => minutes);
const lastEvents = async (item: Item, count: number) =>
	(await h.events(item.id))
		.slice(-count)
		.map(({ actor_id, payload: { changed, estimate } }) => ({
			actor: actor_id,
			changed,
			estimate,
		}));

const stored = () =>
	Promise.all([
		h.snapshot(),
		q("SELECT * FROM card_time_estimates ORDER BY card_id, user_id"),
		q("SELECT id, time_source FROM cards ORDER BY id"),
	]);

/** Expects this answer, with nothing stored or published. */
async function changesNothing(
	send: () => Promise<{ status: number; body: unknown }>,
	status: number,
	expected: object = {},
) {
	const before = await stored();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(expected);
	expect(res.status).toBe(status);
	expect(await stored()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

describe.runIf(process.env.RUN_INTEGRATION)("managing an estimate", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		task = await h.task("Checkout form");
		await h.assign(task, maya, citra, budi);
		h.as(maya);
		mockPublishEvent.mockClear();
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("dividing equally", () => {
		it("gives equal parts, and minutes left over to the first by name", async () => {
			const { version } = await h.stored(task.id);
			for (const [total, parts] of [
				[600, [200, 200, 200]],
				[100, [34, 33, 33]],
				[101, [34, 34, 33]],
				[1, [1, 0, 0]],
				[0, [0, 0, 0]],
				[599_999, [200_000, 200_000, 199_999]],
			] as const) {
				const res = await divide(task, total);
				expect(res.status).toBe(200);
				expect(res.body).toMatchObject({ minutes: total, missing: 0 });
				expect(await minutesOf(task)).toEqual(parts);
			}
			expect((await h.stored(task.id)).version).toBe(version);
		});

		it("orders equal names the same way every time", async () => {
			const twin: Person = { ...adi, id: adi.id + 1, username: "twin2920" };
			await q(
				`INSERT INTO users (id, username, display_name, password_hash)
				 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
				[twin.id, twin.username, twin.displayName],
			);
			await q(
				`INSERT INTO workspace_members (workspace_id, user_id, role)
				 VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
				[h.fx.workspaceId, twin.id],
			);
			const pair = await h.task("Pair");
			await h.assign(pair, twin);
			await h.assign(pair, adi);
			expect((await divide(pair, 3)).status).toBe(200);
			expect(await h.parts(pair)).toEqual([
				{ user_id: adi.id, minutes: 2 },
				{ user_id: twin.id, minutes: 1 },
			]);
		});

		it("replaces known parts and records each old value once", async () => {
			await h.part(task, budi, 90);
			await h.part(task, citra, 40);
			expect((await divide(task, 120)).status).toBe(200);
			expect(await lastEvents(task, 1)).toEqual([
				{
					actor: maya.id,
					changed: ["estimate"],
					estimate: {
						divided: 120,
						parts: [
							{ userId: budi.id, name: "Budi", from: 90, to: 40 },
							{ userId: maya.id, name: "Maya", from: null, to: 40 },
						],
					},
				},
			]);
			await changesNothing(() => divide(task, 120), 200, { minutes: 120 });
		});

		it("keeps the stored part of someone who was removed", async () => {
			await h.part(task, budi, 90);
			await h.unassign(task, budi);
			expect((await divide(task, 60)).status).toBe(200);
			await h.assign(task, budi);
			expect(await minutesOf(task)).toEqual([90, 30, 30]);
		});

		it("works on a Subtask, and tells about its Task too", async () => {
			const child = await h.subtask(task.key);
			await h.assign(child, budi, citra);
			mockPublishEvent.mockClear();
			expect((await divide(child, 30)).status).toBe(200);
			expect(await minutesOf(child)).toEqual([15, 15]);
			expect(
				mockPublishEvent.mock.calls.map(([, event]) => event.payload),
			).toEqual([{ key: child.key }, { key: task.key }]);
		});

		it("is only for managers, and only when parts count", async () => {
			const now = await token(task);
			h.as(budi);
			for (const sent of [now, "old"]) {
				await changesNothing(
					() => h.divide(task, { minutes: 60, token: sent }),
					403,
					{
						error:
							"Only Owners, Admins and this project's managers can divide an estimate.",
					},
				);
			}
			h.as(adi);
			expect((await divide(task, 60)).status).toBe(200);

			await h.setSource(task, "subtasks");
			await changesNothing(() => divide(task, 90), 409, {
				code: "adds_up_subtasks",
			});
			const nobody = await h.task("Nobody");
			await changesNothing(() => divide(nobody, 90), 400, {
				error: "Assign someone to the task before dividing its time.",
			});
		});

		it("refuses anything but whole minutes and a token", async () => {
			const now = await token(task);
			for (const minutes of [-1, 1.5, 600_000, null, "60", undefined]) {
				await changesNothing(
					() => h.divide(task, { minutes, token: now }),
					400,
					{ error: "minutes must be whole minutes from 0 to 599999" },
				);
			}
			await changesNothing(() => h.divide(task, { minutes: 60 }), 400, {
				error: "token is required",
			});
			await changesNothing(
				() => h.divide(task, { minutes: 60, token: now, from: 1 }),
				400,
			);
		});
	});

	describe("switching the source", () => {
		it("keeps the parts of both, there and back", async () => {
			await h.part(task, budi, 90);
			const children: Item[] = [];
			for (const title of ["Full", "Partly", "Canceled", "Deleted"]) {
				const child = await h.subtask(task.key, title);
				await h.assign(child, budi, citra);
				await h.part(child, budi, 10);
				children.push(child);
			}
			const [full, partly, canceled, deleted] = children;
			await h.part(full, citra, 20);
			await h.setSlot(canceled.id, "canceled");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [
				deleted.id,
			]);
			const { version } = await h.stored(task.id);
			const parts = { minutes: 90, missing: 2 };
			const subtasks = { minutes: 40, missing: 1 };
			expect(await h.estimate(task)).toMatchObject({
				source: "assignees",
				...parts,
				sources: { assignees: parts, subtasks },
			});

			mockPublishEvent.mockClear();
			const there = await switchTo(task, "subtasks");
			expect(there.status).toBe(200);
			expect(there.body).toMatchObject({ source: "subtasks", ...subtasks });
			expect(there.body).toEqual(await h.estimate(task));
			expect(mockPublishEvent).toHaveBeenCalledTimes(1);
			await changesNothing(() => switchTo(task, "subtasks"), 200, subtasks);

			const back = await switchTo(task, "assignees");
			expect(back.body).toMatchObject({ source: "assignees", ...parts });
			expect(await minutesOf(task)).toEqual([90, null, null]);
			expect(await minutesOf(partly)).toEqual([10, null]);
			expect((await h.stored(task.id)).version).toBe(version);
			expect(await lastEvents(task, 2)).toEqual([
				{
					actor: maya.id,
					changed: ["estimate"],
					estimate: { source: "subtasks", from: parts, to: subtasks },
				},
				{
					actor: maya.id,
					changed: ["estimate"],
					estimate: { source: "assignees", from: subtasks, to: parts },
				},
			]);
		});

		it("is only for managers, and never for a Subtask", async () => {
			const child = await h.subtask(task.key);
			for (const source of ["subtasks", "assignees"]) {
				await changesNothing(() => switchTo(child, source), 400, {
					error: "A Subtask always counts its assignees' estimates.",
				});
			}
			await changesNothing(() => switchTo(task, "both"), 400, {
				error: "source must be assignees or subtasks",
			});
			const now = await token(task);
			h.as(budi);
			await changesNothing(
				() => h.putSource(task, { source: "subtasks", token: now }),
				403,
				{
					error:
						"Only Owners, Admins and this project's managers can change what an estimate counts.",
				},
			);
			h.as(adi);
			expect((await switchTo(task, "subtasks")).status).toBe(200);
		});
	});

	it("has nothing to manage without an estimate", async () => {
		const now = await token(task);
		await h.setEnabled(false);
		const divided = { minutes: 60, token: now };
		const switched = { source: "subtasks", token: now };
		const off = { code: "estimates_off" };
		await changesNothing(() => h.divide(task, divided), 409, off);
		await changesNothing(() => h.putSource(task, switched), 409, off);
		const none = { key: "CA-999999" };
		await changesNothing(() => h.divide(none, divided), 404);
		await changesNothing(() => h.putSource(none, switched), 404);
	});

	it("refuses a preview after anything it showed has changed", async () => {
		const child = await h.subtask(task.key, "Copy");
		await h.assign(child, budi);
		let extra: Item;
		const changes: [string, () => Promise<unknown>][] = [
			["a part", () => h.part(task, budi, 60)],
			["someone removed", () => h.unassign(task, citra)],
			["someone assigned", () => h.assign(task, citra)],
			["a Subtask's part", () => h.part(child, budi, 5)],
			["a Subtask's new person", () => h.assign(child, citra)],
			["a Subtask's person removed", () => h.unassign(child, citra)],
			[
				"a new Subtask",
				async () => {
					extra = await h.subtask(task.key, "Images");
				},
			],
			["a canceled Subtask", () => h.setSlot(extra.id, "canceled")],
			["a reopened Subtask", () => h.setSlot(extra.id, "todo")],
			[
				"a deleted Subtask",
				() =>
					q("UPDATE cards SET deleted_at = now() WHERE id = $1", [extra.id]),
			],
			["the source", () => h.setSource(task, "subtasks")],
		];
		for (const [name, change] of changes) {
			const old = await token(task);
			await change();
			expect(await token(task), name).not.toBe(old);
			const changed = { code: "estimate_changed" };
			await changesNothing(
				() => h.divide(task, { minutes: 90, token: old }),
				409,
				changed,
			);
			await changesNothing(
				() => h.putSource(task, { source: "subtasks", token: old }),
				409,
				changed,
			);
		}
	});

	it("lets only the first of two writes at once through", async () => {
		const now = await token(task);
		const statuses = async (...sent: PromiseLike<{ status: number }>[]) =>
			(await Promise.all(sent)).map(({ status }) => status).sort();
		expect(
			await statuses(
				h.divide(task, { minutes: 60, token: now }),
				h.divide(task, { minutes: 90, token: now }),
			),
		).toEqual([200, 409]);
		const next = await token(task);
		expect(
			await statuses(
				h.divide(task, { minutes: 30, token: next }),
				h.putSource(task, { source: "subtasks", token: next }),
			),
		).toEqual([200, 409]);
		await h.setSource(task, "assignees");
		const { people, token: last } = await h.estimate(task);
		const { id, minutes } = people[0];
		expect(
			await statuses(
				h.divide(task, { minutes: 300, token: last }),
				h.put(task, { ...budi, id }, { minutes: 7, from: minutes }),
			),
		).toEqual([200, 409]);
	});

	it("fills in and switches nothing on its own", async () => {
		await h.part(task, budi, 60);
		const { version } = await h.stored(task.id);
		const patched = await h.patch(`/cards/${task.id}`, {
			version,
			assigneeIds: [budi.id, adi.id],
		});
		expect(patched.body).not.toHaveProperty("error");
		expect(patched.status).toBe(200);
		await h.subtask(task.key);
		expect(await h.estimate(task)).toMatchObject({
			source: "assignees",
			minutes: 60,
			missing: 1,
			people: [
				{ id: adi.id, minutes: null },
				{ id: budi.id, minutes: 60 },
			],
		});
		expect(await h.parts(task)).toEqual([{ user_id: budi.id, minutes: 60 }]);
	});
});
