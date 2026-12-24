// #409: starting a sprint, and what a running one prevents.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-start.integration.test.ts
import request, { type Response } from "supertest";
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

const BASE = 2640;
const h = createSubtaskHarness(BASE, currentUser);
const PLAIN = { id: BASE * 10 + 5, username: "starter", displayName: "Pia" };
type Dates = { startDate?: string | null; endDate?: string | null };

/** Today in a time zone; these two are always on different days. */
const EAST = "Pacific/Kiritimati";
const WEST = "Etc/GMT+12";
const today = (zone = "UTC") =>
	new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format();
const DATES = { startDate: "2026-01-01", endDate: "2099-01-01" };

async function plan(dates: Dates = DATES, project = h.project) {
	const res = await h.post(`/tracker/projects/${project}/sprints`, dates);
	expect(res.status).toBe(201);
	return res.body.id as number;
}
const start = (id: number, version = 1) =>
	h.post(`/tracker/sprints/${id}/start`, { version });
const endingOn = (endDate: string) => ({ startDate: "2020-01-01", endDate });
async function taskIn(sprintId: number, title = "Task", slot?: string) {
	const task = await h.task(title, { projectId: h.project, sprintId });
	if (slot) await h.setSlot(task.id, slot);
	return task;
}
const place = async (key: string, sprintId: number | null) => {
	const { version } = await h.item(key);
	return h.patch(`/work-items/${key}/sprint`, { version, sprintId });
};
const setZone = (timezone: string) =>
	q(
		`INSERT INTO workspace_settings (workspace_id, timezone) VALUES ($1, $2)
		 ON CONFLICT (workspace_id) DO UPDATE SET timezone = $2`,
		[BASE, timezone],
	);
const sprintIdsOf = async (...tasks: { id: number }[]) =>
	Promise.all(
		tasks.map(
			async ({ id }) =>
				(await q("SELECT sprint_id FROM cards WHERE id = $1", [id]))[0]
					.sprint_id,
		),
	);
const running = () =>
	q(
		`SELECT id FROM tracker_sprints
		 WHERE project_id = $1 AND started_at IS NOT NULL`,
		[h.project],
	);
const project = async () =>
	(await q("SELECT * FROM tracker_projects WHERE id = $1", [h.project]))[0];
const settings = async (body: object) =>
	h.patch(`/tracker/projects/${h.project}/settings`, {
		version: (await project()).version,
		...body,
	});
const removeProject = async () =>
	request(h.app).delete(h.at(`/tracker/projects/${h.project}`));

const everything = async () => ({
	...(await h.snapshot()),
	projects: await q(
		"SELECT * FROM tracker_projects WHERE workspace_id = $1 ORDER BY id",
		[BASE],
	),
	sprints: await q("SELECT * FROM tracker_sprints ORDER BY id"),
});
/** Expects this refusal, with nothing stored or published. */
async function refuses(
	send: () => Promise<Response>,
	status: number,
	body: object = {},
) {
	const before = await everything();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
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
	await setZone("UTC");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("starting a sprint", () => {
	it("stores the actual start and changes no open Task (S3.1)", async () => {
		const id = await plan();
		for (const slot of ["backlog", "todo", "in_progress"]) {
			await taskIn(id, slot, slot);
		}
		const { cards } = await h.snapshot();
		mockPublishEvent.mockClear();
		const res = await start(id);
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			id,
			...DATES,
			state: "running",
			overdue: false,
			endedAt: null,
			version: 2,
		});
		const age = Date.now() - Date.parse(res.body.startedAt);
		expect(Math.abs(age)).toBeLessThan(60_000);
		expect((await h.snapshot()).cards).toEqual(cards);
		expect(
			await q(
				`SELECT actor_id, payload FROM card_events
				 WHERE workspace_id = $1 AND event_type = 'tracker_sprint_started'`,
				[BASE],
			),
		).toEqual([
			{
				actor_id: h.fx.member.id,
				payload: {
					sprintId: id,
					projectId: h.project,
					name: "Sprint 1",
					released: 0,
				},
			},
		]);
		expect(mockPublishEvent.mock.calls).toEqual([
			[
				BASE,
				{
					type: "tracker.project.updated",
					actor: expect.objectContaining({ id: h.fx.member.id }),
				},
			],
		]);
	});

	it("takes completed and canceled Tasks out first (S3.4)", async () => {
		const id = await plan();
		const open = await taskIn(id, "Open");
		const done = await taskIn(id, "Done", "done");
		const canceled = await taskIn(id, "Canceled", "canceled");
		const before = await h.stored(done.id);
		await start(id).then((res) => expect(res.status).toBe(200));
		expect(await sprintIdsOf(open, done, canceled)).toEqual([id, null, null]);
		expect(await h.stored(done.id)).toEqual({
			...before,
			sprint_id: null,
			sprint_position: null,
		});
	});

	it("starts without Tasks (S3.5)", async () => {
		expect((await start(await plan())).status).toBe(200);
	});

	it.each([
		[
			{},
			"startDate",
			"Add a start and an end date before starting this sprint.",
		],
		[
			{ endDate: "2099-01-01" },
			"startDate",
			"Add a start date before starting this sprint.",
		],
		[
			{ startDate: "2026-01-01" },
			"endDate",
			"Add an end date before starting this sprint.",
		],
		[
			endingOn("2020-02-01"),
			"endDate",
			"The end date has passed. Choose today or later.",
		],
	])("says which date to fix: %j (S3.2)", async (dates, field, error) => {
		const id = await plan(dates);
		await refuses(() => start(id), 400, {
			error,
			fieldErrors: { [field]: error },
		});
	});

	it("reads today and overdue in the workspace time zone (S3.2, S3.6)", async () => {
		const id = await plan(endingOn(today(WEST)));
		await setZone(EAST);
		await refuses(() => start(id), 400);
		await setZone(WEST);
		expect((await start(id)).body).toMatchObject({ overdue: false });
		await setZone(EAST);
		const { body } = await h.get(`/tracker/projects/${h.project}/sprints`);
		expect(body.sprints).toMatchObject([
			{ id, state: "running", overdue: true },
		]);
	});

	it("reads UTC without a workspace setting", async () => {
		await q("DELETE FROM workspace_settings WHERE workspace_id = $1", [BASE]);
		const id = await plan(endingOn(today()));
		expect((await start(id)).body).toMatchObject({ overdue: false });
	});

	it("keeps one sprint running, also when two start at once (S3.3)", async () => {
		const ids = [await plan(), await plan(), await plan()];
		const all = await Promise.all(ids.map((id) => start(id)));
		expect(all.map((res) => res.status).sort()).toEqual([200, 409, 409]);
		for (const res of all.filter((r) => r.status === 409)) {
			expect(res.body).toEqual({
				error: "Another sprint is running. End it first.",
				code: "another_running",
			});
		}
		expect(await running()).toHaveLength(1);
	});

	it("refuses a sprint that is not planned or was changed (S1.8)", async () => {
		const id = await plan();
		await refuses(() => start(id, 2), 409, { code: "version_conflict" });
		await start(id);
		await refuses(() => start(id, 2), 409, { code: "already_started" });
		await q("UPDATE tracker_sprints SET ended_at = now() WHERE id = $1", [id]);
		await refuses(() => start(id, 2), 409, { code: "sprint_ended" });
		await refuses(() => h.post(`/tracker/sprints/${id}/start`, {}), 400);
		await refuses(
			() => h.post("/tracker/sprints/x/start", { version: 1 }),
			400,
		);
	});

	it("is for managers of a live project with planning on (S1.7, S1.9, S1.10)", async () => {
		const id = await plan();
		Object.assign(currentUser, PLAIN);
		await refuses(() => start(id), 403);
		Object.assign(currentUser, h.fx.member);
		await settings({ sprintsEnabled: false });
		await refuses(() => start(id), 409, { code: "sprints_off" });
		const foreign = await h.insertProject("Theirs", h.fx.foreignWorkspaceId);
		const [other] = await q(
			`INSERT INTO tracker_sprints (project_id, number, name)
			 VALUES ($1, 1, 'Theirs') RETURNING id`,
			[foreign],
		);
		await refuses(() => start(other.id), 404);
		await refuses(() => start(2_000_000_000), 404);
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			h.project,
		]);
		await refuses(() => start(id), 404);
	});

	it("waits for a status change and decides on the new status", async () => {
		const id = await plan();
		const task = await taskIn(id);
		const done = await h.statusId("done");
		const res = await during(
			[["UPDATE cards SET status_id = $2 WHERE id = $1", [task.id, done]]],
			() => start(id),
			{ waits: false },
		);
		expect(res.status).toBe(200);
		expect(await sprintIdsOf(task)).toEqual([null]);
	});

	it("lets any member add and take out Tasks while it runs (S3.7)", async () => {
		const id = await plan();
		const task = await h.task();
		await start(id);
		Object.assign(currentUser, PLAIN);
		expect((await place(task.key, id)).status).toBe(200);
		const added = await taskIn(id, "New");
		expect(await sprintIdsOf(task, added)).toEqual([id, id]);
		expect((await place(task.key, null)).status).toBe(200);
		expect(await sprintIdsOf(task, added)).toEqual([null, id]);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("while a sprint runs", () => {
	it("keeps sprint planning on (S8.1)", async () => {
		await start(await plan());
		await refuses(() => settings({ sprintsEnabled: false }), 409, {
			error: "End the running sprint first.",
			code: "sprint_running",
		});
		for (const body of [
			{ timeEstimatesEnabled: true },
			{ sprintsEnabled: true },
		]) {
			expect((await settings(body)).status).toBe(200);
		}
	});

	it("keeps planned sprints and their Tasks while off (S8.3)", async () => {
		const ids = [await plan(), await plan()];
		const [a, b, c] = [
			await taskIn(ids[0], "A"),
			await taskIn(ids[0], "B"),
			await taskIn(ids[1], "C"),
		];
		const { version } = await h.item(b.key);
		await h.patch(`/work-items/${b.key}/sprint`, {
			version,
			sprintId: ids[0],
			afterKey: a.key,
		});
		const read = async () => ({
			sprints: (await h.get(`/tracker/projects/${h.project}/sprints`)).body
				.sprints,
			tasks: await Promise.all(
				[a, b, c].map(async ({ key }) => {
					const { sprintId, sprintPosition } = await h.item(key);
					return { sprintId, sprintPosition };
				}),
			),
		});
		const before = await read();
		expect(before.sprints.map(({ id }: { id: number }) => id)).toEqual(ids);
		expect(before.tasks[1].sprintPosition).toBeLessThan(
			before.tasks[0].sprintPosition as number,
		);
		expect((await settings({ sprintsEnabled: false })).status).toBe(200);
		expect((await read()).sprints).toEqual([]);
		expect((await settings({ sprintsEnabled: true })).status).toBe(200);
		expect(await read()).toEqual(before);
	});

	it("starts or turns off, never both (S8.1b)", async () => {
		for (let round = 0; round < 6; round++) {
			const id = await plan();
			const both = await Promise.all([
				start(id),
				settings({ sprintsEnabled: false }),
			]);
			expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
			const { sprints_enabled } = await project();
			expect(await running()).toHaveLength(sprints_enabled ? 1 : 0);
			await q("DELETE FROM tracker_sprints WHERE project_id = $1", [h.project]);
			await q(
				"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
				[h.project],
			);
		}
	});

	it("keeps the project (S9.1)", async () => {
		const id = await plan();
		await taskIn(id);
		await start(id);
		await refuses(removeProject, 409, {
			error: "End the running sprint before deleting this project.",
			code: "sprint_running",
		});
		await q("UPDATE tracker_sprints SET ended_at = now() WHERE id = $1", [id]);
		expect((await removeProject()).status).toBe(204);
	});
});
