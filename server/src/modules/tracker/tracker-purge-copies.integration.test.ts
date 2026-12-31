// #559: no copy of a purged card's title stays, and nothing else changes.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-purge-copies.integration.test.ts
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const { currentUser, SCHEMA } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	SCHEMA: `purge_copies_${process.pid}_${Date.now()}`,
}));

vi.mock("../../db/pool.js", async () => {
	await import("dotenv/config");
	const { createScratchPool } = await import(
		"../../db/scratch-pool-test-support.js"
	);
	return { pool: createScratchPool(SCHEMA) };
});
vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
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

import { db } from "../../db/kysely.js";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { cardIsPurged, getTicketHistory } from "../agent/index.js";
import { trash } from "./purge-harness.test-support.js";
import { createSubtaskHarness, q } from "./subtask-harness.test-support.js";
import { purgeTrash } from "./tracker-purge.js";
import { countCopies } from "./tracker-purge-copies.js";

const h = createSubtaskHarness(55970, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

let scratch: ScratchSchema;

beforeAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	scratch = await createScratchSchema("purge_copies", { schema: SCHEMA });
	await applySchema(scratch.client);
});
beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
});
afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await scratch.drop();
	await pool.end();
});

const card = async (title: string) => (await h.task(title)).id;

const entry = (
	cardId: number | null,
	type: string,
	payload: object,
	at: string | null = null,
) =>
	q(
		`INSERT INTO card_events (workspace_id, card_id, actor_id, event_type, payload, created_at)
		VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()))`,
		[h.fx.workspaceId, cardId, h.fx.member.id, type, payload, at],
	);

/** One of every copy, for a card to purge and a live one beside it. */
async function seed() {
	const old = await card("Secret old");
	const live = await card("Kept live");
	for (const [id, title] of [
		[old, "Secret old"],
		[live, "Kept live"],
	] as const) {
		await entry(id, "update", { cardTitle: title });
		await entry(id, "update", { title, previousTitle: title });
		await entry(id, "checklist_item_added", { itemId: 1, title });
		await entry(id, "linear_ticket_created", {
			title,
			issueUrl: `https://linear.app/${title}`,
			issueIdentifier: "T-1",
		});
		await entry(null, "delete", { cardId: id, cardTitle: title });
		await q(
			`INSERT INTO notifications (user_id, workspace_id, type, title, body, card_id)
			VALUES ($1, $2, 'comment', $3, $3, $4)`,
			[h.fx.member.id, h.fx.workspaceId, title, id],
		);
	}
	await entry(live, "tracker_dependency_added", {
		cardTitle: "Kept live",
		predecessorId: old,
		predecessorTitle: "Secret old",
	});
	const [sprint] = await q(
		`INSERT INTO tracker_sprints (project_id, number, name) VALUES ($1, 1, 'S')
		RETURNING id`,
		[h.project],
	);
	for (const [id, title] of [
		[old, "Secret old"],
		[live, "Kept live"],
	] as const) {
		await q(
			`INSERT INTO tracker_sprint_events (sprint_id, card_id, workspace_name, title, kind)
			VALUES ($1, $2, 'W', $3, 'in_scope')`,
			[sprint.id, id, title],
		);
	}
	const [baseline] = await q(
		`INSERT INTO tracker_baselines (project_id, name, saved_by_name, snapshot)
		VALUES ($1, 'B', 'me', $2) RETURNING id`,
		[
			h.project,
			{
				phases: [],
				tasks: [
					{ id: old, key: "CW-1", title: "Secret old" },
					{ id: live, key: "CW-2", title: "Kept live" },
				],
			},
		],
	);
	await trash(old);
	return { old, live, baseline: baseline.id as number };
}

const copies = async () => ({
	events: await q("SELECT * FROM card_events ORDER BY id"),
	notifications: await q("SELECT * FROM notifications ORDER BY id"),
	sprint: await q("SELECT * FROM tracker_sprint_events ORDER BY id"),
	baselines: await q("SELECT * FROM tracker_baselines ORDER BY id"),
});

/** A row without the fields a title can be in. */
const rest = (rows: any[]) =>
	rows.map(({ payload, title, body, snapshot, source_deleted, ...row }) => row);

run("copies of a purged card", () => {
	it("keeps no title, and changes nothing else", async () => {
		const { old, live, baseline } = await seed();
		const before = await copies();
		const cards = await q("SELECT * FROM cards WHERE id <> $1 ORDER BY id", [
			old,
		]);
		const flow = await q("SELECT * FROM card_flow_absences ORDER BY 1, 2");
		const key = await q("SELECT key_number FROM cards WHERE id = $1", [old]);

		const counts = db.transaction().execute((trx) => countCopies(trx, [old]));
		expect(await counts).toEqual({
			activityEntries: 7,
			notifications: 1,
			sprintEntries: 1,
			baselines: 1,
		});
		expect((await purgeTrash()).purged).toBe(1);

		const after = await copies();
		expect(JSON.stringify(after)).not.toContain("Secret");
		for (const name of [
			"events",
			"notifications",
			"sprint",
			"baselines",
		] as const) {
			expect(rest(after[name])).toEqual(rest(before[name]));
		}
		const of = (rows: any[], id: number) =>
			rows.filter((r) => r.card_id === id);
		for (const name of ["events", "notifications", "sprint"] as const) {
			const liveBefore = of(before[name], live).map((r) =>
				r.payload?.predecessorId
					? { ...r, payload: { cardTitle: "Kept live", predecessorId: old } }
					: r,
			);
			expect(of(after[name], live)).toEqual(liveBefore);
		}
		expect(of(after.notifications, old)).toMatchObject([
			{ title: "Deleted item", body: null, source_deleted: true },
		]);
		expect(of(after.sprint, old)).toMatchObject([{ title: "Deleted item" }]);
		const [{ snapshot }] = await q(
			"SELECT snapshot FROM tracker_baselines WHERE id = $1",
			[baseline],
		);
		expect(snapshot.tasks).toEqual([
			{ id: old, key: "CW-1", title: "Deleted item" },
			{ id: live, key: "CW-2", title: "Kept live" },
		]);
		expect(
			await q("SELECT * FROM cards WHERE id <> $1 ORDER BY id", [old]),
		).toEqual(cards);
		expect(await q("SELECT * FROM card_flow_absences ORDER BY 1, 2")).toEqual(
			flow,
		);
		expect(
			await q("SELECT key_number FROM cards WHERE id = $1", [old]),
		).toEqual(key);
	});

	it("keeps no reason of a completed Epic", async () => {
		const epics = `/tracker/projects/${h.project}/epics`;
		const epic = (await h.post(epics, { title: "Launch" })).body;
		const task = await card("Open");
		await q("UPDATE cards SET project_id = $2, epic_id = $3 WHERE id = $1", [
			task,
			h.project,
			epic.id,
		]);
		const done = await h.patch(`/tracker/epics/${epic.id}`, {
			version: epic.version,
			state: "done",
			reason: "Secret reason",
		});
		expect(done.status).toBe(200);
		const held = async () =>
			JSON.stringify([await copies(), await q("SELECT * FROM cards")]);
		expect((await held()).split("Secret reason")).toHaveLength(3);
		await q("UPDATE cards SET epic_id = NULL WHERE id = $1", [task]);
		await trash(epic.id);
		// Another entry of the card may have a reason that is not its text.
		await entry(epic.id, "update", { reason: "sync" });
		expect((await purgeTrash()).purged).toBe(1);
		expect(await held()).not.toContain("Secret");
		expect(await held()).toContain('"reason":"sync"');
	});

	it("shows the same title of old deletion entries as before", async () => {
		const gone = await card("Twin");
		const back = await card("Twin");
		const other = await card("Other");
		const at = new Date(Date.now() - 40 * 86_400_000).toISOString();
		await q("UPDATE cards SET deleted_at = $1 WHERE id = $2", [at, gone]);
		await q("UPDATE cards SET old_deleted_at = $1 WHERE id = ANY($2)", [
			at,
			[back, other],
		]);
		for (const title of ["Twin", "Twin", "Other"]) {
			await entry(null, "delete", { cardTitle: title }, at);
		}
		const shown = async () =>
			(await h.get("/activity")).body.events
				.filter((event: any) => event.type === "delete")
				.map((event: any) => event.cardTitle)
				.sort();
		const before = await shown();
		expect(before).toEqual(["Other", null, null].sort());
		await purgeTrash();
		expect(await shown()).toEqual(before);
	});

	it("leaves a baseline closed to every other change", async () => {
		const { baseline } = await seed();
		await purgeTrash();
		for (const change of [
			"name = 'x'",
			"snapshot = snapshot",
			`snapshot = '{"phases":[],"tasks":[]}'`,
			`snapshot = jsonb_set(snapshot, '{tasks,1,title}', '"Deleted item"')`,
		]) {
			await expect(
				q(`UPDATE tracker_baselines SET ${change} WHERE id = $1`, [baseline]),
			).rejects.toThrow("cannot change");
		}
		await expect(
			q("DELETE FROM tracker_baselines WHERE id = $1", [baseline]),
		).rejects.toThrow("cannot change");
	});

	it("keeps no ticket entry to show, and says the card is purged", async () => {
		const { old, live } = await seed();
		await purgeTrash();
		expect(await getTicketHistory(db, h.fx.workspaceId, old)).toEqual([]);
		expect(await getTicketHistory(db, h.fx.workspaceId, live)).toHaveLength(1);
		await db.transaction().execute(async (trx) => {
			expect(await cardIsPurged(trx, old)).toBe(true);
			expect(await cardIsPurged(trx, live)).toBe(false);
		});
	});

	it("adds the schema a second time without error", async () => {
		await applySchema(scratch.client);
	});
});

run("what stays beside a purged card", () => {
	const day = 86_400_000;
	const then = Date.now() - 40 * day;
	const iso = (ms: number) => new Date(ms).toISOString();
	const deletedAt = (id: number, ms: number) =>
		q("UPDATE cards SET deleted_at = $1 WHERE id = $2", [iso(ms), id]);
	const old = async (title: string, ms: number | null) => {
		const [row] = await entry(
			null,
			"delete",
			{ cardTitle: title },
			ms === null ? null : iso(ms),
		).then(() => q("SELECT max(id) AS id FROM card_events"));
		return row.id as number;
	};
	const payloads = async (ids: number[]) =>
		(
			await q(
				"SELECT payload FROM card_events WHERE id = ANY($1) ORDER BY id",
				[ids],
			)
		).map((row: any) => row.payload);
	const elsewhere = async () =>
		(
			await q(
				"INSERT INTO workspaces (name, owner_user_id) VALUES ('Other', $1) RETURNING id",
				[h.fx.member.id],
			)
		)[0].id as number;

	it("removes the title of a deletion written a moment after it", async () => {
		const gone = await card("Secret old");
		await deletedAt(gone, then);
		const count = () =>
			db.transaction().execute((trx) => countCopies(trx, [gone]));
		const own = (await count()).activityEntries;
		const late = await old("Secret old", then + 20);
		expect((await count()).activityEntries).toBe(own + 1);
		await purgeTrash();
		expect(await payloads([late])).toEqual([{}]);
	});

	it("keeps the late entries that are not the purged card's", async () => {
		const gone = await card("Same");
		const back = await card("Same");
		const live = await card("Live");
		await deletedAt(gone, then);
		await q("UPDATE cards SET old_deleted_at = $1 WHERE id = $2", [
			iso(then + 40),
			back,
		]);
		await q(
			`INSERT INTO card_flow_absences (card_id, workspace_id, created_at, left_at, returned_at)
			VALUES ($1, $2, $3, $3, now())`,
			[back, h.fx.workspaceId, iso(then + 50)],
		);
		const stay = [
			await old("Another", then + 30),
			await old("Same", then + 2 * day),
			await old("Same", then - 20),
			await old("Same", then + 40),
			await old("Same", then + 50),
		];
		await entry(
			null,
			"delete",
			{ cardId: live, cardTitle: "Same" },
			iso(then + 20),
		);
		await q(
			`INSERT INTO card_events (workspace_id, actor_id, event_type, payload, created_at)
			VALUES ($1, $2, 'delete', '{"cardTitle":"Same"}', $3)`,
			[await elsewhere(), h.fx.member.id, iso(then + 20)],
		);
		const all = () =>
			q(
				"SELECT * FROM card_events WHERE card_id IS NULL AND event_type = 'delete' ORDER BY id",
			);
		const before = await all();
		expect(before.length).toBe(stay.length + 2);
		await purgeTrash();
		expect(await all()).toEqual(before);
	});

	it("keeps old deletion entries of kept cards, and no other title", async () => {
		const gone = await card("Gone");
		const restored = await card("Renamed");
		const moved = await card("Moved");
		await deletedAt(gone, then);
		await q("UPDATE cards SET old_deleted_at = $1 WHERE id = $2", [
			iso(then - day),
			restored,
		]);
		await q(
			`INSERT INTO card_flow_absences (card_id, workspace_id, created_at, left_at, returned_at)
			VALUES ($1, $2, $3, $3, now())`,
			[moved, h.fx.workspaceId, iso(then)],
		);
		const kept = [
			await old("Before the rename", then - day),
			await old("Moved", then),
		];
		await entry(
			null,
			"delete",
			{ cardId: restored, cardTitle: "Renamed" },
			iso(then),
		);
		const earlier = await old("Earlier name", then);
		const stored = () =>
			q(
				"SELECT * FROM card_events WHERE card_id IS NULL AND event_type = 'delete' AND id <> $1 AND workspace_id = $2 ORDER BY id",
				[earlier, h.fx.workspaceId],
			);
		const before = await stored();
		expect(before.length).toBe(kept.length + 1);
		await purgeTrash();
		expect(await stored()).toEqual(before);
		expect(await payloads([earlier])).toEqual([{}]);
	});

	it("keeps another workspace's entry, live links and live predecessors", async () => {
		const gone = await card("Gone");
		const first = await card("First");
		const second = await card("Second");
		await q(
			`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
			VALUES ($1, $2, $4), ($3, $2, $4)`,
			[first, second, gone, h.project],
		);
		await entry(second, "tracker_dependency_added", {
			predecessorId: first,
			predecessorTitle: "First",
		});
		await q(
			`INSERT INTO card_events (workspace_id, card_id, actor_id, event_type, payload)
			VALUES ($1, $2, $3, 'linear_ticket_created', '{"title":"Theirs","issueUrl":"u"}')`,
			[await elsewhere(), gone, h.fx.member.id],
		);
		const others = () =>
			q(
				"SELECT * FROM card_events WHERE card_id IS DISTINCT FROM $1 OR workspace_id <> $2 ORDER BY id",
				[gone, h.fx.workspaceId],
			);
		const before = await others();
		await trash(gone);
		await purgeTrash();
		expect(await others()).toEqual(before);
		expect(
			await q("SELECT predecessor_id, successor_id FROM tracker_dependencies"),
		).toEqual([{ predecessor_id: first, successor_id: second }]);
	});

	it("keeps a baseline closed to a title replacement with another change", async () => {
		const { old: gone, baseline } = await seed();
		await q("UPDATE cards SET purged_at = now() WHERE id = $1", [gone]);
		await expect(
			q(
				"UPDATE tracker_baselines SET name = 'x', snapshot = tracker_baseline_purged(snapshot) WHERE id = $1",
				[baseline],
			),
		).rejects.toThrow("cannot change");
	});
});
