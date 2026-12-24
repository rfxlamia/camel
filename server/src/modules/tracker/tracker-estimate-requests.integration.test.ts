// #410: asking for estimates, drafts, and what answers a request.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimate-requests.integration.test.ts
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
import { initNotificationService } from "../notifications/index.js";
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { during, type Item, q } from "./subtask-harness.test-support.js";

const BASE = 2960; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra, maya, adi } = h;
type Person = typeof budi;

let task: Item;
let stop: () => void;

const itemPath = (item: { key: string }) =>
	`/work-items/${item.key}/estimate/requests`;
const sprintPath = (id: number) => `/tracker/sprints/${id}/estimate-requests`;
const ask = (path: string, people: Person[], more: object = {}, as = maya) => {
	h.as(as);
	return h.post(path, { userIds: people.map(({ id }) => id), ...more });
};
const asked = async (...args: Parameters<typeof ask>) => {
	const res = await ask(...args);
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBe(200);
	return res.body.people;
};
const refused = async (
	sent: Promise<request.Response>,
	status: number,
	body: object = {},
) => {
	const res = await sent;
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
};
const draft = (item: { key: string }, minutes: number | null, as: Person) => {
	h.as(as);
	return request(h.app)
		.put(h.at(`/work-items/${item.key}/estimate/draft`))
		.send({ minutes });
};
/** What this person is asked for in the project. */
const own = async (as: Person, project = h.project) => {
	h.as(as);
	const res = await h.get(`/tracker/projects/${project}/estimate-requests`);
	expect(res.status).toBe(200);
	return res.body.requests;
};
const keys = async (as: Person) =>
	(await own(as)).map(({ key }: { key: string }) => key);
const rows = (item: { id: number }) =>
	q(
		`SELECT user_id, requested_by, due_date::text AS due, draft_minutes AS draft,
			reminded_on::text AS reminded, answered_at IS NOT NULL AS answered
		 FROM card_estimate_requests WHERE card_id = $1 ORDER BY id`,
		[item.id],
	);
const notices = () =>
	q(
		`SELECT user_id, type, title, body, card_id, sprint_id, project_id, actor_id
		 FROM notifications WHERE workspace_id = $1 AND type = 'estimate_request'
		 ORDER BY user_id, id`,
		[BASE],
	);
/** The handler runs after the reply. */
const settled = (count: number) =>
	vi.waitFor(async () => expect(await notices()).toHaveLength(count));
const makeSprint = async (number: number, more = "") =>
	(
		await q(
			`INSERT INTO tracker_sprints (project_id, number, name, start_date,
				end_date, started_at, ended_at)
			 VALUES ($1, $2::int, 'Sprint ' || $2::int, '2026-01-01', '2099-01-01',
				${more || "NULL, NULL"}) RETURNING id`,
			[h.project, number],
		)
	)[0].id as number;
const zone = (name: string) =>
	q(
		`INSERT INTO workspace_settings (workspace_id, timezone) VALUES ($1, $2)
		 ON CONFLICT (workspace_id) DO UPDATE SET timezone = $2`,
		[BASE, name],
	);
const dayIn = async (name: string, plus = 0) =>
	(
		await q("SELECT ((now() AT TIME ZONE $1)::date + $2::int)::text AS day", [
			name,
			plus,
		])
	)[0].day as string;

describe.runIf(process.env.RUN_INTEGRATION)("requests for estimates", () => {
	beforeEach(async () => {
		await h.reset();
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[h.project],
		);
		await q("DELETE FROM notifications WHERE workspace_id = $1", [BASE]);
		await zone("UTC");
		task = await h.task();
		await h.assign(task, budi, citra);
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		stop?.();
		stop = initNotificationService();
	});
	afterAll(async () => {
		stop?.();
		await dropCollabWorkspaces(BASE);
		await q("DELETE FROM users WHERE id = ANY($1)", [
			[budi, citra, maya, adi].map(({ id }) => id),
		]);
		await pool.end();
	});

	it("asks the chosen people with a missing part of a Task (E5.1, E5.3)", async () => {
		await h.part(task, citra, 30);
		h.as(maya);
		const person = (who: Person, more: object = {}) => ({
			...who,
			missing: 1,
			asked: 0,
			dueDate: null,
			...more,
		});
		expect((await h.get(itemPath(task))).body).toEqual({
			people: [person(budi)],
		});
		mockPublishEvent.mockClear();
		expect(
			await asked(itemPath(task), [budi, budi, citra], {
				dueDate: "2099-12-28",
			}),
		).toEqual([person(budi, { asked: 1, dueDate: "2099-12-28" })]);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			BASE,
			expect.objectContaining({ type: "tracker.project.updated" }),
		);
		await settled(1);
		expect(await notices()).toEqual([
			{
				user_id: budi.id,
				type: "estimate_request",
				title: "Maya asked for your estimate",
				body: "Task, by 28 Dec 2099",
				card_id: task.id,
				sprint_id: null,
				project_id: null,
				actor_id: maya.id,
			},
		]);
		h.as(budi);
		const inbox = await request(h.app).get(h.at("/notifications"));
		expect(inbox.body.notifications[0]).toMatchObject({
			type: "estimate_request",
			taskKey: task.key,
		});
		expect(await own(budi)).toEqual([
			{
				id: task.id,
				key: task.key,
				title: "Task",
				task: null,
				dueDate: "2099-12-28",
				draft: null,
				askedBy: "Maya",
			},
		]);
		expect(await own(citra)).toEqual([]);
	});

	it("asks for the open Subtasks' parts when the Task adds them up", async () => {
		const [a, b, closed] = [
			await h.subtask(task.key, "A"),
			await h.subtask(task.key, "B"),
			await h.subtask(task.key, "Closed"),
		];
		for (const child of [a, b, closed]) await h.assign(child, adi);
		await h.setSlot(closed.id, "canceled");
		// Its Task still counts its own people, so nobody uses these parts.
		await refused(ask(itemPath(a), [adi]), 400);
		await h.setSource(task, "subtasks");
		h.as(maya);
		expect((await h.get(itemPath(task))).body.people).toMatchObject([
			{ id: adi.id, missing: 2, asked: 0 },
		]);
		expect(await asked(itemPath(b), [adi])).toMatchObject([
			{ missing: 1, asked: 1 },
		]);
		await refused(ask(itemPath(task), [budi]), 400);
		expect(await asked(itemPath(task), [adi])).toMatchObject([
			{ missing: 2, asked: 2 },
		]);
		await settled(2);
		expect((await notices()).map(({ card_id }) => card_id)).toEqual([
			b.id,
			task.id,
		]);
		expect(await own(adi)).toMatchObject([
			{ key: a.key, title: "A", task: { key: task.key, title: "Task" } },
			{ key: b.key },
		]);
		expect(await rows(closed)).toEqual([]);
	});

	it("tells who may ask where somebody can be asked", async () => {
		const canAsk = async (item: Item, as = maya) => {
			h.as(as);
			return (await h.estimate(item)).canAsk;
		};
		const child = await h.subtask(task.key);
		await h.assign(child, adi);
		expect(await canAsk(task)).toBe(true);
		expect(await canAsk(task, adi)).toBe(true);
		expect(await canAsk(task, budi)).toBe(false);
		expect(await canAsk(child)).toBe(false);
		await h.setSource(task, "subtasks");
		expect(await canAsk(child)).toBe(true);
		expect(await canAsk(task)).toBe(true);
		await h.part(child, adi, 5);
		expect(await canAsk(child)).toBe(false);
		expect(await canAsk(task)).toBe(false);
	});

	it("asks for the open Tasks of a sprint, with one notification each (E5.2)", async () => {
		const sprint = await makeSprint(1);
		const make = async (title: string, ...people: Person[]) => {
			const item = await h.task(title, {
				projectId: h.project,
				sprintId: sprint,
			});
			await h.assign(item, ...people);
			return item;
		};
		const parent = await make("Parent");
		const second = await make("Second", budi, citra);
		const closed = await make("Closed", budi);
		await h.setSlot(closed.id, "done");
		await h.setSource(parent, "subtasks");
		for (const title of ["A", "B"])
			await h.assign(await h.subtask(parent.key, title), budi);
		h.as(maya);
		expect((await h.get(sprintPath(sprint))).body.people).toMatchObject([
			{ id: budi.id, missing: 3, asked: 0 },
			{ id: citra.id, missing: 1, asked: 0 },
		]);
		await asked(sprintPath(sprint), [budi]);
		await settled(1);
		expect(await notices()).toMatchObject([
			{
				user_id: budi.id,
				title: "Maya asked you to estimate 2 tasks",
				body: "Sprint 1, Launch",
				card_id: null,
				sprint_id: sprint,
				project_id: h.project,
			},
		]);
		// A running one too, by a workspace Admin.
		await q("UPDATE tracker_sprints SET started_at = now() WHERE id = $1", [
			sprint,
		]);
		await asked(sprintPath(sprint), [citra], {}, adi);
		await settled(2);
		expect((await notices())[1].title).toBe("Adi asked you to estimate 1 task");
		expect(await rows(second)).toHaveLength(2);
		expect(await rows(closed)).toEqual([]);
	});

	it("asks again on the same request, and says nothing to who asks themself (E5.3)", async () => {
		await h.assign(task, maya);
		const today = await dayIn("UTC");
		await asked(itemPath(task), [budi, maya], { dueDate: today });
		await draft(task, 15, budi);
		expect(await rows(task)).toEqual([
			{
				user_id: budi.id,
				requested_by: maya.id,
				due: today,
				draft: 15,
				reminded: today,
				answered: false,
			},
			expect.objectContaining({ user_id: maya.id }),
		]);
		await asked(itemPath(task), [budi], { dueDate: "2099-01-01" }, adi);
		expect((await rows(task))[0]).toEqual({
			user_id: budi.id,
			requested_by: adi.id,
			due: "2099-01-01",
			draft: 15,
			reminded: null,
			answered: false,
		});
		await asked(itemPath(task), [budi], { dueDate: null });
		expect((await rows(task))[0].due).toBeNull();
		expect(await rows(task)).toHaveLength(2);
		await settled(3);
		expect((await notices()).every(({ user_id }) => user_id === budi.id)).toBe(
			true,
		);
	});

	it("refuses who may not ask, and what cannot be asked", async () => {
		const sprint = await makeSprint(1);
		for (const path of [itemPath(task), sprintPath(sprint)]) {
			const error =
				"Only Owners, Admins and this project's managers can ask for estimates.";
			await refused(ask(path, [budi], {}, citra), 403, { error });
			await refused(h.get(path), 403, { error });
			for (const body of [
				{},
				{ userIds: [] },
				{ userIds: ["1"] },
				{ userIds: [1.5] },
				{ userIds: [budi.id], dueDate: "tomorrow" },
				{ userIds: [budi.id], extra: 1 },
			]) {
				h.as(maya);
				await refused(h.post(path, body), 400);
			}
			await refused(ask(path, [adi]), 400, {
				error: "None of these people has an estimate missing here.",
			});
		}
		h.as(maya);
		await refused(h.get("/work-items/CW-999999/estimate/requests"), 404);
		await refused(h.get(sprintPath(2_000_000_000)), 404);
		await refused(h.get(sprintPath(await makeSprint(2, "now(), now()"))), 409, {
			code: "sprint_ended",
		});
		await q(
			"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
			[h.project],
		);
		await refused(ask(sprintPath(sprint), [budi]), 409, {
			code: "sprints_off",
		});
		await h.setEnabled(false);
		const off = { code: "estimates_off" };
		for (const path of [itemPath(task), sprintPath(sprint)]) {
			await refused(ask(path, [budi]), 409, off);
			await refused(h.get(path), 409, off);
		}
		await refused(draft(task, 5, budi), 409, off);
		const list = `/tracker/projects/${h.project}/estimate-requests`;
		await refused(h.get(list), 409, off);
		await refused(h.get("/tracker/projects/2000000000/estimate-requests"), 404);
		expect(await rows(task)).toEqual([]);
		expect(await notices()).toEqual([]);
	});

	it.each([
		["Pacific/Kiritimati"],
		["Etc/GMT+12"],
	])("takes the deadline by the calendar of %s", async (name) => {
		await zone(name);
		await refused(
			ask(itemPath(task), [budi], { dueDate: await dayIn(name, -1) }),
			400,
			{
				fieldErrors: {
					dueDate: "The deadline has passed. Choose today or later.",
				},
			},
		);
		const today = await dayIn(name);
		await asked(itemPath(task), [budi], { dueDate: today });
		expect(await rows(task)).toMatchObject([{ due: today, reminded: today }]);
	});

	it("keeps a draft for its person alone (E5.4)", async () => {
		await refused(draft(task, 5, budi), 409, { code: "not_asked" });
		await asked(itemPath(task), [budi, citra]);
		for (const minutes of [-1, 1.5, 600_000, "5"]) {
			await refused(draft(task, minutes as number, budi), 400);
		}
		mockPublishEvent.mockClear();
		const res = await draft(task, 54321, budi);
		expect(res.body).toEqual({ request: { dueDate: null, draft: 54321 } });
		expect(mockPublishEvent).not.toHaveBeenCalled();
		expect(await own(budi)).toMatchObject([{ draft: 54321 }]);
		expect(await h.estimate(task)).toMatchObject({
			minutes: null,
			missing: 2,
			request: { dueDate: null, draft: 54321 },
		});
		expect(await own(citra)).toMatchObject([{ draft: null }]);
		h.as(maya);
		for (const path of [
			`/work-items/${task.key}/estimate`,
			`/work-items/${task.key}`,
			`/work-items/${task.key}/events`,
			itemPath(task),
		]) {
			const { status, text } = await h.get(path);
			expect(status).toBe(200);
			expect(text).not.toContain("54321");
		}
		expect((await h.estimate(task)).request).toBeNull();
		expect((await draft(task, null, budi)).body.request.draft).toBeNull();
	});

	it("is answered by submitting, which is recorded like any part (E5.4)", async () => {
		await asked(itemPath(task), [budi, citra]);
		await draft(task, 54321, budi);
		const saved = await h.part(task, budi, 60);
		expect(saved).toMatchObject({ minutes: 60, missing: 1 });
		h.as(budi);
		expect((await h.estimate(task)).request).toBeNull();
		expect(await own(budi)).toEqual([]);
		expect(await own(citra)).toHaveLength(1);
		expect((await h.events(task.id)).at(-1)).toMatchObject({
			actor_id: budi.id,
			payload: {
				estimate: { userId: budi.id, name: "Budi", from: null, to: 60 },
			},
		});
		// Clearing it later does not ask again.
		await h.part(task, budi, null, 60);
		expect(await own(budi)).toEqual([]);
		await asked(itemPath(task), [budi]);
		expect(await own(budi)).toMatchObject([{ draft: null }]);
	});

	it("is answered by a manager's edit and by dividing", async () => {
		await asked(itemPath(task), [budi, citra]);
		h.as(maya);
		expect((await h.put(task, budi, { minutes: 0, from: null })).status).toBe(
			200,
		);
		expect(await own(budi)).toEqual([]);
		h.as(maya);
		const { token } = await h.estimate(task);
		expect((await h.divide(task, { minutes: 10, token })).status).toBe(200);
		expect(await own(citra)).toEqual([]);
		expect((await rows(task)).map(({ answered }) => answered)).toEqual([
			true,
			true,
		]);
	});

	it("rests while it does not apply, and comes back (E5.7)", async () => {
		const child = await h.subtask(task.key);
		await h.assign(child, citra);
		await h.setSource(task, "subtasks");
		await asked(itemPath(task), [citra]);
		await h.setSource(task, "assignees");
		await asked(itemPath(task), [budi]);
		/** A Task closes after its Subtask, and opens before it. */
		const closed = (slot: string) => async () => {
			await h.setSlot(child.id, "done");
			await h.setSlot(task.id, slot);
		};
		const reopened = async () => {
			await h.setSlot(task.id, "backlog");
			await h.setSlot(child.id, "backlog");
		};
		const deleted = (value: string) => () =>
			q(`UPDATE cards SET deleted_at = ${value} WHERE id = $1`, [task.id]);
		const reasons: [() => Promise<unknown>, () => Promise<unknown>][] = [
			[() => h.unassign(task, budi), () => h.assign(task, budi)],
			[closed("done"), reopened],
			[closed("canceled"), reopened],
			[
				() => h.setSource(task, "subtasks"),
				() => h.setSource(task, "assignees"),
			],
		];
		for (const [end, back] of reasons) {
			expect(await keys(budi)).toEqual([task.key]);
			await end();
			expect(await keys(budi)).toEqual([]);
			await refused(draft(task, 5, budi), 409, { code: "not_asked" });
			await back();
		}
		await draft(task, 25, budi);
		await h.setEnabled(false);
		await h.setEnabled(true);
		expect(await own(budi)).toMatchObject([{ key: task.key, draft: 25 }]);

		expect(await keys(citra)).toEqual([]);
		await h.setSource(task, "subtasks");
		expect(await keys(citra)).toEqual([child.key]);
		await h.setSlot(child.id, "done");
		expect(await keys(citra)).toEqual([]);
		await h.setSlot(child.id, "backlog");
		// A project that has them on takes the request along.
		const other = await h.insertProject("Other");
		await h.setEnabled(true, other);
		await q("UPDATE cards SET project_id = $2 WHERE id = $1", [task.id, other]);
		expect(await keys(citra)).toEqual([]);
		expect(await own(citra, other)).toHaveLength(1);
		await q("DELETE FROM cards WHERE id = $1", [child.id]);
		await deleted("now()")();
		expect(await own(budi, other)).toEqual([]);
	});

	it("never holds up a sprint or a Task (E5.8, E7.3)", async () => {
		await h.insertColumn("Done", { role: "todo", isDone: true });
		const sprint = await makeSprint(1);
		const item = await h.task("Asked", {
			projectId: h.project,
			sprintId: sprint,
		});
		await h.assign(item, budi);
		await asked(sprintPath(sprint), [budi]);
		h.as(maya);
		const started = await h.post(`/tracker/sprints/${sprint}/start`, {
			version: 1,
		});
		expect(started.status).toBe(200);
		const completed = await h.patch(`/work-items/${item.key}`, {
			version: (await h.stored(item.id)).version,
			statusId: await h.statusId("done"),
		});
		expect(completed.body.error).toBeUndefined();
		expect(completed.status).toBe(200);
		const ended = await h.post(`/tracker/sprints/${sprint}/end`, {
			version: started.body.version,
			moveTo: null,
			tasks: [],
		});
		expect(ended.status).toBe(200);
		expect(await h.estimate(item)).toMatchObject({ minutes: null, missing: 1 });
	});

	it("does not ask for a part that is saved at the same moment", async () => {
		// The part is stored, but not its answer: that needs the request to exist.
		const res = await during(
			[
				["SELECT 1 FROM cards WHERE id = $1 FOR NO KEY UPDATE", [task.id]],
				[
					"INSERT INTO card_time_estimates (card_id, user_id, minutes) VALUES ($1, $2, 5)",
					[task.id, budi.id],
				],
			],
			() => ask(itemPath(task), [budi]),
			{ waits: false },
		);
		expect(res.status).toBe(400);
		expect(await rows(task)).toEqual([]);
	});
});
