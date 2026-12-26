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
		await entry(id, "tracker_item_updated", { title, previousTitle: title });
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
