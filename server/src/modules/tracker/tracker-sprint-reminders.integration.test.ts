// #409: managers are reminded on the day a sprint is planned to start or end.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-reminders.integration.test.ts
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
import { createSubtaskHarness, q } from "./subtask-harness.test-support.js";

const push = vi.hoisted(() => vi.fn());
vi.mock("../notifications/sse.js", async (original) => ({
	...(await original<object>()),
	pushNotificationToUser: push,
}));

import { runSprintReminders } from "../notifications/index.js";

const BASE = 2690;
const h = createSubtaskHarness(BASE, currentUser);
const DINA = BASE * 10 + 4;
const RAKA = BASE * 10 + 5;
const ADMIN = BASE * 10 + 6;
// Jakarta is UTC+7: its 10 March starts on 9 March at 17:00 UTC.
const START_DAY = new Date("2031-03-09T17:00:30Z");
const END_DAY = new Date("2031-03-20T17:59:30Z");
const hours = (from: Date, count: number) =>
	new Date(from.getTime() + count * 3_600_000);

let sprint: number;

const insertSprint = async (projectId = h.project, number = 4) => {
	const [row] = await q(
		`INSERT INTO tracker_sprints (project_id, number, name, start_date, end_date)
		 VALUES ($1, $2, $3, '2031-03-10', '2031-03-21') RETURNING id`,
		[projectId, number, `Sprint ${number}`],
	);
	return row.id as number;
};
const start = (id = sprint) =>
	q("UPDATE tracker_sprints SET started_at = now() WHERE id = $1", [id]);
const setZone = (zone: string) =>
	q(
		`INSERT INTO workspace_settings (workspace_id, timezone) VALUES ($1, $2)
		 ON CONFLICT (workspace_id) DO UPDATE SET timezone = $2`,
		[BASE, zone],
	);
const reminders = () =>
	q(
		`SELECT user_id, title, body, sprint_id, project_id FROM notifications
		 WHERE workspace_id = ANY($1) AND type = 'sprint_reminder'
		 ORDER BY id`,
		[[BASE, BASE + 1]],
	);
const remindedAt = async (...moments: Date[]) => {
	for (const moment of moments) await runSprintReminders(moment);
	return (await reminders()).map((row) => [row.user_id, row.title]);
};

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await setZone("Asia/Jakarta");
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	for (const [id, name] of [
		[DINA, "Dina"],
		[RAKA, "Raka"],
		[ADMIN, "Ade"],
	]) {
		await q(
			`INSERT INTO users (id, username, display_name, password_hash)
			 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
			[id, `reminders${id}`, name],
		);
		await q(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
			 VALUES ($1, $2, $3) ON CONFLICT (workspace_id, user_id) DO NOTHING`,
			[BASE, id, id === ADMIN ? "admin" : "member"],
		);
	}
	for (const id of [DINA, RAKA]) {
		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[h.project, BASE, id],
		);
	}
	sprint = await insertSprint();
	push.mockClear();
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = ANY($1)", [[DINA, RAKA, ADMIN]]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("sprint reminders", () => {
	it("reminds each manager once on the start day, and starts nothing (S6.6)", async () => {
		await Promise.all([
			runSprintReminders(START_DAY),
			runSprintReminders(START_DAY),
		]);
		await runSprintReminders(new Date("2031-03-09T17:59:59Z"));
		const reminder = {
			title: "Sprint 4 is planned to start today",
			body: "Launch",
			sprint_id: sprint,
			project_id: h.project,
		};
		expect(await reminders()).toHaveLength(2);
		expect(await reminders()).toEqual(
			expect.arrayContaining([
				{ user_id: DINA, ...reminder },
				{ user_id: RAKA, ...reminder },
			]),
		);
		expect(push).toHaveBeenCalledTimes(2);
		expect(push).toHaveBeenCalledWith(
			DINA,
			BASE,
			expect.objectContaining(reminder),
		);
		expect(
			await q("SELECT started_at FROM tracker_sprints WHERE id = $1", [sprint]),
		).toEqual([{ started_at: null }]);
	});

	it("reminds on the end day of a running sprint, and ends nothing (S6.6)", async () => {
		await start();
		expect(await remindedAt(START_DAY, END_DAY, END_DAY)).toEqual([
			[DINA, "Sprint 4 is planned to end today"],
			[RAKA, "Sprint 4 is planned to end today"],
		]);
		expect(
			await q("SELECT ended_at FROM tracker_sprints WHERE id = $1", [sprint]),
		).toEqual([{ ended_at: null }]);
	});

	it("reminds of both days of a sprint that starts in time", async () => {
		await runSprintReminders(START_DAY);
		await start();
		expect(await remindedAt(END_DAY)).toHaveLength(4);
	});

	it("says nothing on other days, later that day, or at the end of a planned sprint", async () => {
		expect(
			await remindedAt(
				hours(START_DAY, -24),
				new Date("2031-03-09T16:59:59Z"),
				new Date("2031-03-09T18:00:00Z"),
				hours(START_DAY, 24),
				END_DAY,
			),
		).toEqual([]);
	});

	it("tells Owners and Admins of a project without managers (S6.4)", async () => {
		await q("DELETE FROM tracker_project_managers WHERE project_id = $1", [
			h.project,
		]);
		const people = (await remindedAt(START_DAY)).map(([user]) => user);
		expect(people).toEqual([h.fx.member.id, ADMIN]);
	});

	it.each([
		[
			"has ended",
			"UPDATE tracker_sprints SET started_at = now(), ended_at = now() WHERE id = $1",
		],
		[
			"was deleted",
			"UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1",
		],
		[
			"is in a project with planning off (S8.2)",
			`UPDATE tracker_projects SET sprints_enabled = false
			 WHERE id = (SELECT project_id FROM tracker_sprints WHERE id = $1)`,
		],
		[
			"is in a deleted project",
			`UPDATE tracker_projects SET deleted_at = now()
			 WHERE id = (SELECT project_id FROM tracker_sprints WHERE id = $1)`,
		],
	])("says nothing about a sprint that %s", async (_name, change) => {
		await q(change, [sprint]);
		expect(await remindedAt(START_DAY, END_DAY)).toEqual([]);
	});

	it("goes by each workspace's own day", async () => {
		// Without settings the day is UTC's.
		const foreign = await h.insertProject("Foreign", BASE + 1);
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[foreign],
		);
		await insertSprint(foreign, 9);
		const owner = h.fx.outsider.id;
		expect(await remindedAt(START_DAY)).toHaveLength(2);
		expect((await remindedAt(new Date("2031-03-10T00:10:00Z"))).at(-1)).toEqual(
			[owner, "Sprint 9 is planned to start today"],
		);
		expect(await reminders()).toHaveLength(3);
	});

	it("survives a query that fails, because nothing awaits the run", async () => {
		await expect(
			runSprintReminders(new Date(Number.NaN)),
		).resolves.toBeUndefined();
	});

	it("reminds on a day that starts at 01:00", async () => {
		// Santiago moves its clocks at midnight, so 7 September 2031 has no 00:00.
		await setZone("America/Santiago");
		const [day] = await q(
			`SELECT ('2031-09-07'::timestamp AT TIME ZONE 'America/Santiago') AS at,
			 to_char('2031-09-07'::timestamp AT TIME ZONE 'America/Santiago'
				AT TIME ZONE 'America/Santiago', 'HH24:MI') AS local`,
		);
		expect(day.local).toBe("01:00");
		await q(
			"UPDATE tracker_sprints SET start_date = '2031-09-07', end_date = '2031-09-20' WHERE id = $1",
			[sprint],
		);
		expect(await remindedAt(day.at)).toHaveLength(2);
	});
});
