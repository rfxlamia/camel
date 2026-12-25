// #410, E5.6: whoever has not answered a request is reminded on its deadline.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimate-reminders.integration.test.ts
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

const push = vi.hoisted(() => vi.fn());
vi.mock("../notifications/sse.js", async (original) => ({
	...(await original<object>()),
	pushNotificationToUser: push,
}));

import { runEstimateReminders } from "../notifications/index.js";

const BASE = 2970; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra, maya, adi } = h;
const DAY = "2031-03-10";
// Jakarta is UTC+7: its 10 March starts on 9 March at 17:00 UTC.
const START = new Date("2031-03-09T17:00:00Z");
const NOON = new Date("2031-03-10T05:00:00Z");
const END = new Date("2031-03-10T16:59:59Z");

let task: Item;

const zone = (name: string) =>
	q(
		`INSERT INTO workspace_settings (workspace_id, timezone) VALUES ($1, $2)
		 ON CONFLICT (workspace_id) DO UPDATE SET timezone = $2`,
		[BASE, name],
	);
const ask = async (
	item: Item,
	people: (typeof budi)[],
	dueDate: string | null = DAY,
) => {
	h.as(maya);
	const res = await h.post(`/work-items/${item.key}/estimate/requests`, {
		userIds: people.map(({ id }) => id),
		dueDate,
	});
	expect(res.body.error).toBeUndefined();
};
const another = async (title: string, project = h.project) => {
	const item = await h.task(title, { projectId: project });
	await h.assign(item, budi);
	return item;
};
const reminders = async () =>
	(
		await q(
			`SELECT user_id, title, body, project_id FROM notifications
			 WHERE workspace_id = $1 AND type = 'estimate_reminder'
			 ORDER BY user_id, id`,
			[BASE],
		)
	).map((row) => Object.values(row));
/** The reminders after these runs. */
const after = async (...moments: Date[]) => {
	for (const moment of moments) await runEstimateReminders(moment);
	return reminders();
};
const one = (who: typeof budi, title = "Your estimate is due today") => [
	who.id,
	title,
	"Launch",
	h.project,
];

describe.runIf(process.env.RUN_INTEGRATION)("estimate reminders", () => {
	beforeEach(async () => {
		await h.reset();
		await q("DELETE FROM notifications WHERE workspace_id = $1", [BASE]);
		await zone("Asia/Jakarta");
		task = await h.task();
		await h.assign(task, budi, citra);
		push.mockClear();
	});
	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await q("DELETE FROM users WHERE id = ANY($1)", [
			[budi, citra, maya, adi].map(({ id }) => id),
		]);
		await pool.end();
	});

	it("reminds each person once, also with two servers", async () => {
		await ask(task, [budi, citra]);
		await Promise.all([START, START, START].map(runEstimateReminders));
		expect(await after(START, NOON, END)).toEqual([one(budi), one(citra)]);
		expect([...push.mock.calls].sort((a, b) => a[0] - b[0])).toEqual(
			[budi, citra].map(({ id }) => [
				id,
				BASE,
				expect.objectContaining({
					type: "estimate_reminder",
					project_id: h.project,
					card_id: null,
				}),
			]),
		);
	});

	it.each([
		["Asia/Jakarta", "2031-03-09T17:00:00Z", "2031-03-10T17:00:00Z"],
		["America/New_York", "2031-03-10T04:00:00Z", "2031-03-11T04:00:00Z"],
		["Pacific/Kiritimati", "2031-03-09T10:00:00Z", "2031-03-10T10:00:00Z"],
	])("keeps to the day of %s", async (name, start, end) => {
		await zone(name);
		await ask(task, [budi]);
		const before = (iso: string) => new Date(Date.parse(iso) - 1000);
		expect(await after(before(start), new Date(end))).toEqual([]);
		// Whenever a server is up that day.
		expect(await after(before(end))).toEqual([one(budi)]);
	});

	it("counts what is due in each project", async () => {
		const other = await h.insertProject("Other");
		await h.setEnabled(true, other);
		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[other, BASE, maya.id],
		);
		await ask(task, [budi]);
		await ask(await another("Second"), [budi]);
		await ask(await another("Later"), [budi], "2031-03-11");
		await ask(await another("Whenever"), [budi], null);
		await ask(await another("Elsewhere", other), [budi]);
		expect((await after(START)).sort()).toEqual(
			[
				one(budi, "2 estimates are due today"),
				[budi.id, "Your estimate is due today", "Other", other],
			].sort(),
		);
	});

	it("says nothing about a request made today for today", async () => {
		const [{ day }] = await q(
			"SELECT ((now() AT TIME ZONE 'Asia/Jakarta')::date)::text AS day",
		);
		await ask(task, [budi], day);
		expect(await after(new Date())).toEqual([]);
	});

	it("follows a deadline that was moved", async () => {
		await ask(task, [budi], "2031-03-09");
		expect(await after(new Date("2031-03-09T05:00:00Z"))).toHaveLength(1);
		await ask(task, [budi]);
		expect(await after(NOON)).toHaveLength(2);
	});

	it("skips what is answered or does not apply (E5.7)", async () => {
		const split = await h.task("Split");
		await h.assign(await h.subtask(split.key), adi);
		await h.setSource(split, "subtasks");
		await ask(split, [adi]);
		await h.setSource(split, "assignees");
		await ask(task, [budi, citra]);
		await h.part(task, citra, 0);
		const none = async (stop: () => unknown, back: () => unknown) => {
			await stop();
			expect(await after(START)).toEqual([]);
			await back();
		};
		await none(
			() => h.setEnabled(false),
			() => h.setEnabled(true),
		);
		await none(
			() => h.unassign(task, budi),
			() => h.assign(task, budi),
		);
		const deleted = (value: string) => () =>
			q(`UPDATE cards SET deleted_at = ${value} WHERE id = $1`, [task.id]);
		await none(deleted("now()"), deleted("NULL"));
		await none(
			() => h.setSlot(task.id, "done"),
			() => h.setSlot(task.id, "backlog"),
		);
		// It applies again, the same day.
		expect(await after(NOON)).toEqual([one(budi)]);
	});

	it("does not remind twice a day when another request comes back", async () => {
		const second = await another("Second");
		await ask(task, [budi]);
		await ask(second, [budi]);
		await h.unassign(second, budi);
		expect(await after(START)).toEqual([one(budi)]);
		await h.assign(second, budi);
		expect(await after(NOON, END)).toEqual([one(budi)]);
	});

	it("tries again after a failure", async () => {
		await ask(task, [budi]);
		await q(
			`ALTER TABLE notifications ADD CONSTRAINT refuse_estimate_reminder
			 CHECK (type <> 'estimate_reminder') NOT VALID`,
		);
		try {
			expect(await after(START)).toEqual([]);
		} finally {
			await q(
				"ALTER TABLE notifications DROP CONSTRAINT refuse_estimate_reminder",
			);
		}
		expect(push).not.toHaveBeenCalled();
		expect(await after(NOON)).toEqual([one(budi)]);
	});
});
