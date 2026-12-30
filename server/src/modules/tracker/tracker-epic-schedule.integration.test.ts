// server/src/modules/tracker/tracker-epic-schedule.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-schedule.integration.test.ts
// Epic start and target dates (#633).
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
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

import {
	type CollabFixture,
	dropCollabWorkspaces,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 633100; // Unused by the other collab-fixture suites.
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

const q = async (text: string, params: unknown[] = []) =>
	(await pool.query(text, params)).rows;

let fx: CollabFixture;
let project: number;

const at = (rest: string, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}${rest}`;

async function insertProject(name: string, ws = fx.workspaceId) {
	const [row] = await q(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[ws, name],
	);
	return row.id as number;
}

const createEpic = (body: object, projectId: number | string = project) =>
	request(app)
		.post(at(`/tracker/projects/${projectId}/epics`))
		.send(body);

async function resetFixture() {
	fx = await setupCollabFixture(BASE);
	await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [
		[fx.workspaceId, fx.foreignWorkspaceId],
	]);
	Object.assign(currentUser, fx.member);
	project = await insertProject("Launch");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
}

const epicEvents = () =>
	q(
		`SELECT event_type, card_id, actor_id, payload FROM card_events
		 WHERE workspace_id = $1 AND event_type LIKE 'tracker_epic%'
		 ORDER BY id`,
		[fx.workspaceId],
	);
const patchEpic = (id: number | string, body: object, ws = fx.workspaceId) =>
	request(app)
		.patch(at(`/tracker/epics/${id}`, ws))
		.send(body);
const listEpics = async (projectId = project) => {
	const res = await request(app).get(
		at(`/tracker/projects/${projectId}/epics`),
	);
	expect(res.status).toBe(200);
	return res.body.epics as { id: number; key: string; title: string }[];
};
async function epic(title = "Checkout", projectId = project) {
	const res = await createEpic({ title }, projectId);
	expect(res.status).toBe(201);
	return res.body.id as number;
}
const linkTask = (taskId: number, epicId: number | null) =>
	q("UPDATE cards SET epic_id = $2 WHERE id = $1", [taskId, epicId]);

/** Open work assigned to the signed-in member, as My Work counts it. */
const myWorkCount = async () => {
	const res = await request(app).get("/api/my-work/count");
	expect(res.status).toBe(200);
	return res.body.count as number;
};

const SCHEMA = readFileSync(
	fileURLToPath(new URL("../../db/schema.sql", import.meta.url)),
	"utf8",
);

const NONE = {
	startDate: null,
	targetDate: null,
	completedOn: null,
	completionReason: null,
};

describe.runIf(process.env.RUN_INTEGRATION)("epic dates", () => {
	beforeEach(resetFixture);

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it("shows no dates on a new Epic in every read", async () => {
		const created = await createEpic({ title: "Checkout" });
		expect(created.body).toMatchObject(NONE);
		const [listed] = await listEpics();
		expect(listed).toMatchObject(NONE);
		const patched = await patchEpic(created.body.id, {
			version: 1,
			title: "Pay",
		});
		expect(patched.status).toBe(200);
		expect(patched.body).toMatchObject(NONE);
	});

	it("sets, changes and clears the dates", async () => {
		const id = await epic();
		const set = await patchEpic(id, {
			version: 1,
			startDate: "2027-01-10",
			targetDate: "2027-02-01",
		});
		expect(set.status).toBe(200);
		expect(set.body).toMatchObject({
			startDate: "2027-01-10",
			targetDate: "2027-02-01",
			version: 2,
		});
		expect(await listEpics()).toEqual([
			expect.objectContaining({
				startDate: "2027-01-10",
				targetDate: "2027-02-01",
			}),
		]);
		const same = await patchEpic(id, {
			version: 2,
			startDate: "2027-02-01",
			targetDate: "2027-02-01",
		});
		expect(same.status).toBe(200);
		expect(same.body).toMatchObject({
			startDate: "2027-02-01",
			targetDate: "2027-02-01",
		});
		const cleared = await patchEpic(id, {
			version: 3,
			startDate: null,
			targetDate: null,
		});
		expect(cleared.body).toMatchObject({ ...NONE, version: 4 });
	});

	it("refuses a start date after the target date and saves nothing", async () => {
		const id = await epic();
		const both = await patchEpic(id, {
			version: 1,
			title: "Renamed",
			startDate: "2027-03-02",
			targetDate: "2027-03-01",
		});
		expect(both.status).toBe(400);
		expect(both.body.error).toEqual(expect.any(String));
		expect(Object.keys(both.body.fieldErrors).sort()).toEqual([
			"startDate",
			"targetDate",
		]);
		const [row] = await q(
			"SELECT title, version, start_date, end_date FROM cards WHERE id = $1",
			[id],
		);
		expect(row).toMatchObject({
			title: "Checkout",
			version: 1,
			start_date: null,
			end_date: null,
		});

		await patchEpic(id, { version: 1, targetDate: "2027-03-01" });
		const one = await patchEpic(id, { version: 2, startDate: "2027-03-02" });
		expect(one.status).toBe(400);
		expect(one.body.fieldErrors).toHaveProperty("startDate");
		const bad = await patchEpic(id, { version: 2, startDate: "2027-13-40" });
		expect(bad.status).toBe(400);
		expect(bad.body.fieldErrors).toHaveProperty("startDate");
		expect((await listEpics())[0]).toMatchObject({
			startDate: null,
			version: 2,
		});
	});

	it("still saves other changes of an Epic whose stored dates are inverted", async () => {
		const id = await epic();
		await q(
			"UPDATE cards SET start_date = '2027-03-02', end_date = '2027-03-01' WHERE id = $1",
			[id],
		);
		const title = await patchEpic(id, { version: 1, title: "Renamed" });
		expect(title.status).toBe(200);
		const order = await patchEpic(id, { version: 2, afterEpicId: null });
		expect(order.status).toBe(200);
		const state = await patchEpic(id, { version: 2, state: "in_progress" });
		expect(state.status).toBe(200);
		const fixed = await patchEpic(id, { version: 3, startDate: "2027-02-01" });
		expect(fixed.status).toBe(200);
		const worse = await patchEpic(id, { version: 4, startDate: "2027-04-01" });
		expect(worse.status).toBe(400);
	});

	it("keeps an Epic with a target date out of My Work, also when it was an assigned Task", async () => {
		const made = await request(app)
			.post(at("/work-items"))
			.send({ title: "Assigned", projectId: project });
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			made.body.id,
			fx.member.id,
		]);
		expect(await myWorkCount()).toBe(1);
		const ask = await request(app)
			.post(at(`/work-items/${made.body.key}/convert`))
			.send({ version: made.body.version, to: "epic" });
		const res = await request(app)
			.post(at(`/work-items/${made.body.key}/convert`))
			.send({
				version: made.body.version,
				to: "epic",
				confirm: ask.body.conversion?.token,
			});
		expect(res.status).toBe(200);
		const [{ version }] = await q("SELECT version FROM cards WHERE id = $1", [
			made.body.id,
		]);
		await patchEpic(made.body.id, { version, targetDate: "2020-01-01" });
		expect(await myWorkCount()).toBe(0);
	});

	it("answers 409 before 400 when the version is stale", async () => {
		const id = await epic();
		const res = await patchEpic(id, {
			version: 9,
			startDate: "2027-03-02",
			targetDate: "2027-03-01",
		});
		expect(res.status).toBe(409);
		expect(res.body.code).toBe("version_conflict");
	});

	it("treats the stored dates as no change: no version bump and no event", async () => {
		const id = await epic();
		await patchEpic(id, { version: 1, startDate: "2027-01-10" });
		await q("DELETE FROM card_events WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		const res = await patchEpic(id, { version: 2, startDate: "2027-01-10" });
		expect(res.status).toBe(200);
		expect(res.body.version).toBe(2);
		expect(await epicEvents()).toEqual([]);
	});

	it("records the changed dates in the activity event", async () => {
		const id = await epic();
		await q("DELETE FROM card_events WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		await patchEpic(id, {
			version: 1,
			startDate: "2027-01-10",
			targetDate: "2027-02-01",
		});
		const events = await epicEvents();
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({
			event_type: "tracker_epic_updated",
			card_id: id,
			actor_id: fx.member.id,
		});
		expect(events[0].payload.changed).toEqual(["startDate", "targetDate"]);
	});

	it("refuses a date change in an archived project", async () => {
		const id = await epic();
		await q("UPDATE tracker_projects SET archived_at = now() WHERE id = $1", [
			project,
		]);
		const res = await patchEpic(id, { version: 1, startDate: "2027-01-10" });
		expect(res.status).toBeGreaterThanOrEqual(400);
		expect(res.status).toBeLessThan(500);
		const [row] = await q(
			"SELECT start_date, version FROM cards WHERE id = $1",
			[id],
		);
		expect(row).toMatchObject({ start_date: null, version: 1 });
	});

	it("applies the schema twice without changing Epics or their Tasks", async () => {
		const id = await epic();
		await patchEpic(id, { version: 1, targetDate: "2027-02-01" });
		const made = await request(app)
			.post(at("/work-items"))
			.send({ title: "In the Epic", projectId: project });
		expect(made.status).toBe(201);
		await linkTask(made.body.id, id);
		const snapshot = async () =>
			(
				await q(
					`SELECT md5(string_agg(to_jsonb(c)::text, '|' ORDER BY c.id)) AS hash
					 FROM cards c WHERE c.workspace_id = $1`,
					[fx.workspaceId],
				)
			)[0].hash as string;
		const before = await snapshot();
		await pool.query(SCHEMA);
		await pool.query(SCHEMA);
		expect(await snapshot()).toBe(before);
	});

	const order = async () => (await listEpics()).map((e) => e.title);
	const named = async (...titles: string[]) => {
		const ids: number[] = [];
		for (const title of titles) ids.push(await epic(title));
		return ids;
	};
	const reorder = (id: number, version: number, afterEpicId: number | null) =>
		patchEpic(id, { version, afterEpicId });

	it("lists new Epics last, in the order they were made", async () => {
		await named("A", "B", "C");
		expect(await order()).toEqual(["A", "B", "C"]);
		expect((await listEpics()).map((e: any) => e.position)).toEqual([
			1024, 2048, 3072,
		]);
	});

	it.each([
		["last", 0, "B", ["B", "C", "A"]],
		["first", 2, null, ["C", "A", "B"]],
		["the middle", 2, "A", ["A", "C", "B"]],
	])("moves an Epic to %s and keeps it after a reload", async (_n, which, after, expected) => {
		const ids = await named("A", "B", "C");
		const anchor = after === null ? null : ids["ABC".indexOf(after as string)]!;
		const res = await reorder(ids[which as number]!, 1, anchor);
		expect(res.status).toBe(200);
		expect(res.body.version).toBe(2);
		if (after === "B" && which === 0) {
			const last = await reorder(ids[0]!, 2, ids[2]!);
			expect(last.status).toBe(200);
		}
		expect(await order()).toEqual(expected);
	});

	it("answers 409 for a stale version and changes nothing", async () => {
		const [a, b] = await named("A", "B");
		const res = await reorder(b!, 7, null);
		expect(res.status).toBe(409);
		expect(res.body.code).toBe("version_conflict");
		expect(a).toBeDefined();
		expect(await order()).toEqual(["A", "B"]);
	});

	it("refuses an anchor that is itself, deleted or of another project", async () => {
		const [a, b] = await named("A", "B");
		const other = await insertProject("Second");
		const foreign = await epic("Elsewhere", other);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [b]);
		for (const anchor of [a!, b!, foreign, 999999]) {
			const res = await reorder(a!, 1, anchor);
			expect(res.status).toBe(400);
			expect(res.body.fieldErrors).toHaveProperty("afterEpicId");
		}
		const both = await patchEpic(a!, {
			version: 1,
			projectId: other,
			afterEpicId: null,
		});
		expect(both.status).toBe(400);
		expect(both.body.fieldErrors).toHaveProperty("afterEpicId");
		const [row] = await q("SELECT version FROM cards WHERE id = $1", [a]);
		expect(row.version).toBe(1);
	});

	it("treats a move to where the Epic already is as no change", async () => {
		const [a, b] = await named("A", "B");
		await q("DELETE FROM card_events WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		const res = await reorder(b!, 1, a!);
		expect(res.status).toBe(200);
		expect(res.body.version).toBe(1);
		expect(await epicEvents()).toEqual([]);
	});

	it("respaces the project when the positions are too close", async () => {
		const [a, b, c] = await named("A", "B", "C");
		await q("UPDATE cards SET epic_position = 5 WHERE id = $1", [a]);
		await q("UPDATE cards SET epic_position = 5 + 1e-10 WHERE id = $1", [b]);
		await q("UPDATE cards SET epic_position = 6 WHERE id = $1", [c]);
		const res = await reorder(c!, 1, a!);
		expect(res.status).toBe(200);
		expect(await order()).toEqual(["A", "C", "B"]);
		const rows = await q(
			"SELECT epic_position FROM cards WHERE project_id = $1 AND item_type = 'epic' ORDER BY epic_position",
			[project],
		);
		expect(rows.map((r) => r.epic_position)).toEqual([1024, 2048, 3072]);
		const [sibling] = await q("SELECT version FROM cards WHERE id = $1", [b]);
		expect(sibling.version).toBe(1);
	});

	it("records the order in the event and refuses it in an archived project", async () => {
		const [a, b] = await named("A", "B");
		await q("DELETE FROM card_events WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		await reorder(b!, 1, null);
		const events = await epicEvents();
		expect(events).toHaveLength(1);
		expect(events[0].payload.changed).toEqual(["order"]);
		await q("UPDATE tracker_projects SET archived_at = now() WHERE id = $1", [
			project,
		]);
		const res = await reorder(a!, 1, null);
		expect(res.status).toBeGreaterThanOrEqual(400);
		expect(res.status).toBeLessThan(500);
		expect(await order()).toEqual(["B", "A"]);
	});

	it("refuses a whole PATCH that is refused: the order stays", async () => {
		const [a, b] = await named("A", "B");
		const res = await patchEpic(b!, {
			version: 1,
			afterEpicId: null,
			startDate: "2027-03-02",
			targetDate: "2027-03-01",
		});
		expect(res.status).toBe(400);
		expect(await order()).toEqual(["A", "B"]);
		expect(a).toBeDefined();
	});

	it("places an Epic last when it moves to another project", async () => {
		const [a] = await named("A");
		const other = await insertProject("Second");
		await epic("X", other);
		const preview = await patchEpic(a!, { version: 1, projectId: other });
		expect(preview.status).toBe(409);
		const done = await patchEpic(a!, {
			version: 1,
			projectId: other,
			confirmMove: preview.body.move.token,
		});
		expect(done.status).toBe(200);
		expect((await listEpics(other)).map((e) => e.title)).toEqual(["X", "A"]);
	});

	it("gives existing Epics their key order once and leaves it alone afterwards", async () => {
		const ids = await named("A", "B", "C");
		await q("UPDATE cards SET epic_position = NULL WHERE id = ANY($1)", [ids]);
		await q("UPDATE tracker_projects SET archived_at = now() WHERE id = $1", [
			project,
		]);
		await pool.query(SCHEMA);
		expect((await listEpics()).map((e) => e.title)).toEqual(["A", "B", "C"]);
		const [{ hash }] = await q(
			"SELECT md5(string_agg(epic_position::text, ',' ORDER BY id)) AS hash FROM cards WHERE project_id = $1 AND item_type = 'epic'",
			[project],
		);
		await pool.query(SCHEMA);
		const [{ hash: again }] = await q(
			"SELECT md5(string_agg(epic_position::text, ',' ORDER BY id)) AS hash FROM cards WHERE project_id = $1 AND item_type = 'epic'",
			[project],
		);
		expect(again).toBe(hash);
	});

	it("lets only an Epic have an order", async () => {
		const made = await request(app)
			.post(at("/work-items"))
			.send({ title: "A task", projectId: project });
		await expect(
			q("UPDATE cards SET epic_position = 1 WHERE id = $1", [made.body.id]),
		).rejects.toMatchObject({
			code: "23514",
			constraint: "cards_epic_position_shape",
		});
	});

	it("keeps the order through conversion in both directions", async () => {
		await named("A", "B");
		const made = await request(app)
			.post(at("/work-items"))
			.send({ title: "Was a task", projectId: project });
		const convert = async (key: string, version: number, to: string) => {
			const body = { version, to };
			const ask = await request(app)
				.post(at(`/work-items/${key}/convert`))
				.send(body);
			const res = await request(app)
				.post(at(`/work-items/${key}/convert`))
				.send({ ...body, confirm: ask.body.conversion?.token });
			expect(res.status).toBe(200);
			return res.body.converted;
		};
		const converted = await convert(made.body.key, made.body.version, "epic");
		expect(await order()).toEqual(["A", "B", "Was a task"]);
		await q(
			"UPDATE cards SET completed_on = '2027-01-01', completion_reason = 'x' WHERE id = $1",
			[converted.id],
		);
		const [{ version }] = await q("SELECT version FROM cards WHERE id = $1", [
			converted.id,
		]);
		await convert(converted.key, version, "task");
		const [row] = await q(
			"SELECT epic_position, completed_on, completion_reason FROM cards WHERE id = $1",
			[converted.id],
		);
		expect(row).toEqual({
			epic_position: null,
			completed_on: null,
			completion_reason: null,
		});
	});
});
