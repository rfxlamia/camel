// #409: ending a sprint and moving its open Tasks on.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-end.integration.test.ts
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
import {
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2660;
const h = createSubtaskHarness(BASE, currentUser);
const PLAIN = { id: BASE * 10 + 5, username: "ender", displayName: "Pia" };
const DATES = { startDate: "2026-01-01", endDate: "2099-01-01" };
type Sprint = { id: number; name: string; state: string; version: number };

let sprint: number;
let next: number;
let done: number;

const plan = async (project = h.project) => {
	const res = await h.post(`/tracker/projects/${project}/sprints`, DATES);
	expect(res.status).toBe(201);
	return res.body.id as number;
};
const start = (id = sprint, version = 1) =>
	h.post(`/tracker/sprints/${id}/start`, { version });
const end = (body: object = {}, id = sprint) =>
	h.post(`/tracker/sprints/${id}/end`, { version: 2, moveTo: null, ...body });
const place = (key: string, body: object) =>
	h.patch(`/work-items/${key}/sprint`, body);
const taskIn = (sprintId: number, title = "Task"): Promise<Item> =>
	h.task(title, { projectId: h.project, sprintId });
const complete = async (item: Item) => {
	const res = await h.post(`/cards/${item.id}/move`, {
		toColumnId: done,
		index: 0,
	});
	expect(res.status).toBe(200);
};
const list = async (): Promise<Sprint[]> =>
	(await h.get(`/tracker/projects/${h.project}/sprints`)).body.sprints;
const titles = async (sprintId: number | null) =>
	(
		await q(
			`SELECT title FROM cards
			 WHERE project_id = $1 AND sprint_id IS NOT DISTINCT FROM $2
			   AND item_type = 'task' AND deleted_at IS NULL
			 ORDER BY sprint_position NULLS LAST, id`,
			[h.project, sprintId],
		)
	).map((row) => row.title as string);
const work = () =>
	q(
		`SELECT id, status_id, column_id, position, plan_position, version, done_at
		 FROM cards WHERE workspace_id = $1 ORDER BY id`,
		[BASE],
	);
type Entry = {
	card_id: number;
	kind: string;
	title: string;
	destination_name: string | null;
};
const log = (id = sprint): Promise<Entry[]> =>
	q(
		`SELECT card_id, kind, title, destination_name
		 FROM tracker_sprint_events WHERE sprint_id = $1 ORDER BY id`,
		[id],
	) as Promise<Entry[]>;
/** The rows that ending writes, as [title, kind, destination]. */
const results = async () =>
	(await log())
		.filter(({ kind }) => kind === "closed" || kind === "moved_on")
		.map((row) => [row.title, row.kind, row.destination_name]);

const everything = async () => ({
	...(await h.snapshot()),
	sprints: await q("SELECT * FROM tracker_sprints ORDER BY id"),
	log: await q("SELECT * FROM tracker_sprint_events ORDER BY id"),
});
/** Expects this refusal, with nothing stored or published. */
async function refuses(
	send: () => Promise<request.Response>,
	status: number,
	code?: string,
) {
	const before = await everything();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body.code).toBe(code);
	expect(res.status).toBe(status);
	expect(await everything()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	await q(
		`INSERT INTO users (id, username, display_name, password_hash)
		 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[PLAIN.id, PLAIN.username, PLAIN.displayName],
	);
	await q(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
		 VALUES ($1, $2, 'member') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[BASE, PLAIN.id],
	);
	done = await h.insertColumn("Done", {
		role: "todo",
		isDone: true,
		position: 3000,
	});
	sprint = await plan();
	next = await plan();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("ending a sprint", () => {
	it("keeps results and moves open Tasks to No sprint (S4.1, S4.3, S4.8)", async () => {
		const made: Item[] = [];
		for (const title of ["A", "B", "C", "X", "D", "E"]) {
			made.push(await taskIn(sprint, title));
		}
		await start();
		for (const task of made.slice(0, 3)) await complete(task);
		// Completed first, canceled in the end.
		await complete(made[3]);
		await h.setSlot(made[3].id, "canceled");
		await h.patch(`/cards/${made[0].id}`, { title: "A renamed" });
		const before = await work();
		mockPublishEvent.mockClear();
		const res = await end();
		expect(res.status).toBe(200);
		expect(res.body).toEqual({
			sprint: expect.objectContaining({
				id: sprint,
				state: "ended",
				overdue: false,
				endedAt: expect.any(String),
				version: 3,
			}),
			created: null,
			completed: 3,
			canceled: 1,
			moved: 2,
		});
		expect(await work()).toEqual(before);
		expect(await titles(sprint)).toEqual([]);
		expect((await titles(null)).slice().sort()).toEqual([
			"A renamed",
			"B",
			"C",
			"D",
			"E",
			"X",
		]);
		expect(await results()).toEqual([
			["A renamed", "closed", null],
			["B", "closed", null],
			["C", "closed", null],
			["X", "closed", null],
			["D", "moved_on", null],
			["E", "moved_on", null],
		]);
		// The last status row before `closed` tells completed from canceled.
		expect(
			(await log())
				.filter((row) => row.card_id === made[3].id)
				.map((row) => row.kind),
		).toEqual(["in_scope", "completed", "canceled", "closed"]);
		expect((await list()).find((s) => s.id === next)?.state).toBe("planned");
		expect(
			await q(
				`SELECT actor_id, payload FROM card_events
				 WHERE workspace_id = $1 AND event_type = 'tracker_sprint_ended'`,
				[BASE],
			),
		).toEqual([
			{
				actor_id: h.fx.member.id,
				payload: {
					sprintId: sprint,
					projectId: h.project,
					name: "Sprint 1",
					completed: 3,
					canceled: 1,
					moved: 2,
				},
			},
		]);
		expect(mockPublishEvent.mock.calls).toEqual([
			[BASE, expect.objectContaining({ type: "tracker.project.updated" })],
		]);
	});

	it("moves Tasks behind those of a planned sprint, in their order (S4.2)", async () => {
		await taskIn(next, "There");
		const [a, b, c] = [
			await taskIn(sprint, "A"),
			await taskIn(sprint, "B"),
			await taskIn(sprint, "C"),
		];
		await place(c.key, { version: 1, sprintId: sprint, afterKey: a.key });
		await start();
		const res = await end({
			moveTo: next,
			tasks: [{ id: b.id, moveTo: null }],
		});
		expect(res.body).toMatchObject({ created: null, moved: 3 });
		expect(await titles(next)).toEqual(["There", "C", "A"]);
		expect(await titles(null)).toEqual(["B"]);
		expect(await results()).toEqual(
			expect.arrayContaining([
				["C", "moved_on", "Sprint 2"],
				["A", "moved_on", "Sprint 2"],
				["B", "moved_on", null],
			]),
		);
		// A planned sprint keeps no log.
		expect(await log(next)).toEqual([]);
	});

	it("moves Tasks into one new sprint with the next name (S4.2)", async () => {
		const [a] = [await taskIn(sprint, "A"), await taskIn(sprint, "B")];
		await start();
		const res = await end({
			moveTo: "new",
			tasks: [{ id: a.id, moveTo: "new" }],
		});
		expect(res.body.created).toMatchObject({
			name: "Sprint 3",
			state: "planned",
			startDate: null,
		});
		expect(await titles(res.body.created.id)).toEqual(["A", "B"]);
		expect(await list()).toHaveLength(3);
	});

	it("makes no new sprint when no Task goes there", async () => {
		await complete(await taskIn(sprint));
		await start();
		const res = await end({ moveTo: "new" });
		expect(res.body).toMatchObject({ created: null, moved: 0 });
		expect(await list()).toHaveLength(2);
	});

	it("changes nothing when it fails half-way (S4.3)", async () => {
		await taskIn(sprint);
		await start();
		await q(`CREATE FUNCTION fail_2660() RETURNS trigger LANGUAGE plpgsql AS
			$f$ BEGIN RAISE EXCEPTION 'forced'; END $f$`);
		await q(`CREATE TRIGGER fail_2660 BEFORE INSERT ON tracker_sprint_events
			FOR EACH ROW WHEN (NEW.kind = 'moved_on') EXECUTE FUNCTION fail_2660()`);
		try {
			await refuses(() => end({ moveTo: "new" }), 500);
		} finally {
			await q("DROP FUNCTION fail_2660 CASCADE");
		}
		expect((await end({ moveTo: "new" })).status).toBe(200);
	});

	it("decides on a completion that is still being saved (S4.4)", async () => {
		const task = await taskIn(sprint);
		await start();
		const res = await during(
			[
				[
					"UPDATE cards SET status_id = $2 WHERE id = $1",
					[task.id, await h.statusId("done")],
				],
			],
			() => end({ moveTo: next }),
			{ waits: false },
		);
		expect(res.body).toMatchObject({ completed: 1, moved: 0 });
		expect(await titles(next)).toEqual([]);
	});

	it("applies the choices to what the sprint holds now (S4.4)", async () => {
		const left = await taskIn(sprint, "Left");
		await start();
		await taskIn(sprint, "Late");
		await place(left.key, { version: 1, sprintId: null });
		const res = await end({
			moveTo: next,
			// Also a destination that would be refused.
			tasks: [{ id: left.id, moveTo: 2_000_000_000 }],
		});
		expect(res.body).toMatchObject({ moved: 1 });
		expect(await titles(next)).toEqual(["Late"]);
		expect(await titles(null)).toEqual(["Left"]);
	});

	it("refuses a destination that is no planned sprint here (S4.5)", async () => {
		const other = await h.insertProject("Other");
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[other],
		);
		const foreign = await plan(other);
		const gone = await plan();
		await request(h.app)
			.delete(h.at(`/tracker/sprints/${gone}`))
			.send({ version: 1 });
		await start();
		// Without an open Task too.
		await refuses(() => end({ moveTo: gone }), 409, "bad_destination");
		const task = await taskIn(sprint);
		for (const moveTo of [gone, foreign, sprint, 2_000_000_000]) {
			await refuses(() => end({ moveTo }), 409, "bad_destination");
			await refuses(
				() => end({ moveTo: "new", tasks: [{ id: task.id, moveTo }] }),
				409,
				"bad_destination",
			);
		}
		await end();
		await start(next);
		await refuses(() => end({ moveTo: sprint }, next), 409, "bad_destination");
	});

	it("ends once (S4.6)", async () => {
		await refuses(() => end({ version: 1 }), 409, "not_running");
		await start();
		await refuses(() => end({ version: 1 }), 409, "version_conflict");
		const both = await Promise.all([end(), end()]);
		expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
		await refuses(() => end(), 409, "sprint_ended");
		await refuses(() => end({ version: 3 }), 409, "sprint_ended");
	});

	it("is refused while planning is off (S1.10)", async () => {
		await start();
		// The settings refuse this while a sprint runs, so store it directly.
		await q(
			"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
			[h.project],
		);
		await refuses(() => end(), 409, "sprints_off");
	});

	it("is for managers of a live project (S1.7, S1.9)", async () => {
		await start();
		Object.assign(currentUser, PLAIN);
		await refuses(() => end(), 403);
		Object.assign(currentUser, h.fx.member);
		await refuses(() => end({}, 2_000_000_000), 404);
		for (const body of [
			{ moveTo: undefined },
			{ moveTo: "old" },
			{ moveTo: 0 },
			{ version: undefined },
			{ tasks: [{ id: 1 }] },
			{
				tasks: [
					{ id: 1, moveTo: null },
					{ id: 1, moveTo: "new" },
				],
			},
		]) {
			await refuses(() => end(body), 400);
		}
	});

	it("accepts no change of an ended sprint (S1.5, S4.8)", async () => {
		const [carried, finished] = [
			await taskIn(sprint, "Carried"),
			await taskIn(sprint, "Finished"),
		];
		const loose = await h.task("Loose");
		await start();
		await complete(finished);
		await end({ moveTo: next });
		await refuses(
			() => place(loose.key, { version: 1, sprintId: sprint }),
			409,
			"sprint_ended",
		);
		// A page that still shows the sprint as running.
		const stale = { fromSprintId: sprint };
		for (const [task, body] of [
			[carried, { version: 1, sprintId: null }],
			[carried, { version: 1, sprintId: sprint, afterKey: finished.key }],
			[finished, { version: 2, sprintId: null }],
		] as const) {
			await refuses(
				() => place(task.key, { ...body, ...stale }),
				409,
				"sprint_ended",
			);
		}
		await refuses(
			() => h.patch(`/tracker/sprints/${sprint}`, { version: 3, goal: "x" }),
			409,
			"sprint_ended",
		);
		await refuses(() => start(sprint, 3), 409, "sprint_ended");
		await refuses(
			async () =>
				request(h.app)
					.delete(h.at(`/tracker/sprints/${sprint}`))
					.send({ version: 3 }),
			409,
			"sprint_ended",
		);
		const res = await place(carried.key, {
			version: 1,
			sprintId: null,
			fromSprintId: next,
		});
		expect(res.status).toBe(200);
	});

	it("lets a completed Task reopen without a sprint (S4.9)", async () => {
		const task = await taskIn(sprint);
		await start();
		await complete(task);
		await end();
		const before = await log();
		expect(
			(
				await h.post(`/cards/${task.id}/move`, {
					toColumnId: task.columnId,
					index: 0,
				})
			).status,
		).toBe(200);
		expect(await titles(null)).toEqual(["Task"]);
		expect(await log()).toEqual(before);
	});

	it("agrees with what other members do at the same time (S4.7)", async () => {
		for (let round = 0; round < 12; round++) {
			const [a, b, c, d] = [
				await taskIn(sprint, "A"),
				await taskIn(sprint, "B"),
				await taskIn(sprint, "C"),
				await taskIn(sprint, "D"),
			];
			const out = await h.task("Out");
			expect((await start()).status).toBe(200);
			const moveTo = round % 2 === 0 ? next : null;
			const wait = () =>
				new Promise((resolve) => setTimeout(resolve, (round % 4) * 4));
			const after = async (send: () => Promise<request.Response>) => {
				await wait();
				return send();
			};
			const [ended, ...others] = await Promise.all([
				round % 3 === 0 ? after(() => end({ moveTo })) : end({ moveTo }),
				after(() =>
					h.post(`/cards/${a.id}/move`, { toColumnId: done, index: 0 }),
				),
				after(() => place(out.key, { version: 1, sprintId: sprint })),
				after(() =>
					place(b.key, { version: 1, sprintId: null, fromSprintId: sprint }),
				),
				after(() =>
					place(c.key, {
						version: 1,
						sprintId: sprint,
						fromSprintId: sprint,
						beforeKey: d.key,
					}),
				),
				after(() =>
					h.post("/work-items", {
						title: "New",
						projectId: h.project,
						sprintId: sprint,
					}),
				),
			]);
			for (const res of [ended, ...others]) {
				expect(res.status).toBeLessThan(500);
			}
			expect(ended.status).toBe(200);
			const [completed, added, taken, , created] = others;
			expect(completed.status).toBe(200);

			expect(await titles(sprint)).toEqual([]);
			const rows = await log();
			const last = new Map(rows.map((row) => [row.card_id, row.kind]));
			const first = rows.findIndex(
				({ kind }) => kind === "closed" || kind === "moved_on",
			);
			expect(
				rows
					.slice(first)
					.every(({ kind }) => kind === "closed" || kind === "moved_on"),
			).toBe(true);
			// The history says for each Task what its request was answered.
			expect(last.get(b.id)).toBe(
				taken.status === 200 ? "removed" : "moved_on",
			);
			expect(last.has(out.id)).toBe(added.status === 200);
			expect(rows.some((row) => row.title === "New")).toBe(
				created.status === 201,
			);
			expect(ended.body.completed).toBe(last.get(a.id) === "closed" ? 1 : 0);
			expect(ended.body.moved).toBe(
				rows.filter((row) => row.kind === "moved_on").length,
			);
			expect(await titles(next)).toHaveLength(
				moveTo === next ? ended.body.moved : 0,
			);

			await q("DELETE FROM cards WHERE workspace_id = $1", [BASE]);
			sprint = await plan();
		}
	});
});
