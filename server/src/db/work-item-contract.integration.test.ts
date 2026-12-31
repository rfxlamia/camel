// Requires a running PostgreSQL. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/db/work-item-contract.integration.test.ts
//
// Single work-item table contract: schema.sql builds column-less work items on
// `cards` with one key per workspace, and drops the legacy tracker tables only
// when every legacy row was migrated to an existing card.
import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { applySchema } from "./migrate.js";
import { pool } from "./pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "./scratch-schema-test-support.js";

const runIntegration = Boolean(process.env.RUN_INTEGRATION);

const LEGACY_TABLES = [
	"tracker_item_assignees",
	"tracker_item_labels",
	"tracker_events",
	"tracker_items",
];
const LEGACY_FUNCTION = "work_item_merge_block_tracker_insert";

type Seed = { workspaceId: number; statusId: number };

async function seedWorkspace(scratch: ScratchSchema): Promise<Seed> {
	const user = await scratch.client.query(
		"INSERT INTO users (username, display_name, password_hash) VALUES ('u', 'U', 'x') RETURNING id",
	);
	const ws = await scratch.client.query(
		"INSERT INTO workspaces (name, owner_user_id) VALUES ('w', $1) RETURNING id",
		[user.rows[0].id],
	);
	const workspaceId: number = ws.rows[0].id;
	const status = await scratch.client.query(
		"INSERT INTO tracker_vocabularies (workspace_id, kind, name, position, colour, slot) VALUES ($1, 'status', 'Backlog', 1, '#000', 'backlog') RETURNING id",
		[workspaceId],
	);
	return { workspaceId, statusId: status.rows[0].id };
}

const insertCard = async (
	scratch: ScratchSchema,
	seed: Seed,
	keyNumber: number | null,
	deletedAt: string | null = null,
): Promise<number> => {
	const res = await scratch.client.query(
		"INSERT INTO cards (column_id, title, position, workspace_id, status_id, key_number, deleted_at) VALUES (NULL, 't', 1, $1, $2, $3, $4) RETURNING id",
		[seed.workspaceId, seed.statusId, keyNumber, deletedAt],
	);
	return res.rows[0].id;
};

async function legacyTablesPresent(scratch: ScratchSchema): Promise<string[]> {
	const res = await scratch.client.query<{ table_name: string }>(
		"SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2::text[]) ORDER BY table_name",
		[scratch.schema, LEGACY_TABLES],
	);
	return res.rows.map((r) => r.table_name);
}

async function legacyFunctionPresent(scratch: ScratchSchema): Promise<boolean> {
	const res = await scratch.client.query(
		"SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1 AND p.proname = $2",
		[scratch.schema, LEGACY_FUNCTION],
	);
	return res.rows.length > 0;
}

/** One legacy tracker_events row, or one card_events copy of it. */
type LegacyEvent = {
	item: boolean;
	type: string;
	at: string;
	payload?: Record<string, unknown>;
};

type LegacyRow =
	| {
			migratedToId: number | null;
			copyEvents?: boolean;
			/** Legacy events; defaults to one item event and one item-less event. */
			events?: LegacyEvent[];
			/** card_events copies; defaults to `events` when copyEvents is set. */
			copies?: LegacyEvent[];
	  }
	| { noMigratedColumn: true };

const DEFAULT_EVENTS: LegacyEvent[] = [
	{ item: true, type: "tracker_item_created", at: "2026-01-02T00:00:00Z" },
	{ item: false, type: "tracker_project_created", at: "2026-01-03T00:00:00Z" },
];

/**
 * Recreates the frozen pre-contract tables and trigger with one legacy item
 * and its legacy events. With `copyEvents` the merge's card_events copies
 * exist too.
 */
async function createLegacyTables(
	scratch: ScratchSchema,
	seed: Seed,
	row: LegacyRow,
): Promise<void> {
	const withColumn = !("noMigratedColumn" in row);
	await scratch.client.query(`
		CREATE TABLE tracker_items (
			id SERIAL PRIMARY KEY,
			workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
			key_number INTEGER NOT NULL,
			title TEXT NOT NULL
			${withColumn ? ", migrated_to_id INTEGER" : ""}
		);
		CREATE TABLE tracker_item_labels (
			tracker_item_id INTEGER NOT NULL REFERENCES tracker_items(id) ON DELETE CASCADE,
			vocabulary_id INTEGER NOT NULL REFERENCES tracker_vocabularies(id) ON DELETE CASCADE,
			PRIMARY KEY (tracker_item_id, vocabulary_id)
		);
		CREATE TABLE tracker_item_assignees (
			tracker_item_id INTEGER NOT NULL REFERENCES tracker_items(id) ON DELETE CASCADE,
			user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			PRIMARY KEY (tracker_item_id, user_id)
		);
		CREATE TABLE tracker_events (
			id SERIAL PRIMARY KEY,
			tracker_item_id INTEGER REFERENCES tracker_items(id) ON DELETE SET NULL,
			actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
			event_type TEXT NOT NULL,
			payload JSONB NOT NULL DEFAULT '{}',
			workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now()
		);
	`);
	const item = await scratch.client.query(
		withColumn
			? "INSERT INTO tracker_items (workspace_id, key_number, title, migrated_to_id) VALUES ($1, 41, 'legacy', $2) RETURNING id"
			: "INSERT INTO tracker_items (workspace_id, key_number, title) VALUES ($1, 41, 'legacy') RETURNING id",
		withColumn
			? [
					seed.workspaceId,
					(row as { migratedToId: number | null }).migratedToId,
				]
			: [seed.workspaceId],
	);
	await scratch.client.query(
		"INSERT INTO tracker_item_labels (tracker_item_id, vocabulary_id) VALUES ($1, $2)",
		[item.rows[0].id, seed.statusId],
	);
	const events =
		("migratedToId" in row ? row.events : undefined) ?? DEFAULT_EVENTS;
	for (const e of events) {
		await scratch.client.query(
			"INSERT INTO tracker_events (tracker_item_id, event_type, payload, workspace_id, created_at) VALUES ($1, $2, $3, $4, $5)",
			[
				e.item ? item.rows[0].id : null,
				e.type,
				JSON.stringify(e.payload ?? {}),
				seed.workspaceId,
				e.at,
			],
		);
	}
	if ("migratedToId" in row && row.copyEvents) {
		for (const e of row.copies ?? events) {
			await scratch.client.query(
				"INSERT INTO card_events (card_id, event_type, payload, workspace_id, created_at) VALUES ($1, $2, $3, $4, $5)",
				[
					e.item ? row.migratedToId : null,
					e.type,
					JSON.stringify(e.payload ?? {}),
					seed.workspaceId,
					e.at,
				],
			);
		}
	}
	await scratch.client.query(`
		CREATE FUNCTION ${LEGACY_FUNCTION}() RETURNS trigger LANGUAGE plpgsql AS $fn$
		BEGIN
			RAISE EXCEPTION 'tracker_items is closed for new rows';
		END $fn$;
		CREATE TRIGGER trg_tracker_items_block_insert
			BEFORE INSERT ON tracker_items
			FOR EACH ROW EXECUTE FUNCTION ${LEGACY_FUNCTION}();
	`);
}

describe.skipIf(!runIntegration)("work-item single-table contract", () => {
	afterAll(async () => {
		await pool.end();
	});

	it("backfills archived dates and synchronizes bulk writes and clears", async () => {
		const scratch = await createScratchSchema("wic_dates");
		const q = scratch.client;
		try {
			await applySchema(q);
			const seed = await seedWorkspace(scratch);
			await q.query(
				"DROP TRIGGER IF EXISTS cards_update_activity_time ON cards",
			);
			await q.query("ALTER TABLE cards ALTER COLUMN updated_at DROP NOT NULL");
			await q.query("DROP TRIGGER IF EXISTS cards_sync_completion ON cards");
			await q.query("DROP TRIGGER IF EXISTS cards_sync_dates ON cards");
			const id = await insertCard(scratch, seed, 1);
			await insertCard(scratch, seed, 2);
			await q.query(
				"INSERT INTO tracker_projects(workspace_id,name,position) VALUES ($1,'p',1)",
				[seed.workspaceId],
			);
			await q.query(
				"UPDATE cards SET project_id = (SELECT id FROM tracker_projects), due_date='2026-01-01' WHERE id=$1",
				[id],
			);
			await q.query(
				"UPDATE cards SET completed_at='2026-01-02T00:00:00Z', end_date='2026-01-02' WHERE key_number=2",
			);
			await q.query("UPDATE tracker_projects SET archived_at=now()");
			await applySchema(q);
			await applySchema(q);
			expect(
				(
					await q.query(
						"SELECT updated_at = COALESCE(done_at, created_at) AS valid FROM cards",
					)
				).rows,
			).toEqual([{ valid: true }, { valid: true }]);
			await expect(
				q.query("UPDATE cards SET updated_at=NULL WHERE key_number=2"),
			).rejects.toMatchObject({ code: "23502" });
			const completion = async () =>
				(
					await q.query(
						"SELECT done_at, completed_at FROM cards WHERE key_number=2",
					)
				).rows[0];
			expect((await completion()).done_at).toEqual(
				new Date("2026-01-02T00:00:00Z"),
			);
			await q.query("UPDATE cards SET done_at=NULL WHERE key_number=2");
			await applySchema(q);
			expect(await completion()).toEqual({ done_at: null, completed_at: null });
			const dates = async () =>
				(
					await q.query(
						"SELECT due_date::text, end_date::text FROM cards ORDER BY id",
					)
				).rows;
			expect(await dates()).toEqual(
				["2026-01-01", "2026-01-02"].map((date) => ({
					due_date: date,
					end_date: date,
				})),
			);
			await expect(
				q.query("UPDATE cards SET title='blocked' WHERE id=$1", [id]),
			).rejects.toMatchObject({ constraint: "project_archived" });
			await q.query("UPDATE tracker_projects SET archived_at=NULL");
			await q.query("UPDATE cards SET due_date='2026-02-01'");
			expect(await dates()).toEqual(
				Array(2).fill({ due_date: "2026-02-01", end_date: "2026-02-01" }),
			);
			await q.query("UPDATE cards SET end_date=NULL");
			expect(await dates()).toEqual(
				Array(2).fill({ due_date: null, end_date: null }),
			);
		} finally {
			await scratch.drop();
		}
	});

	describe("on a freshly migrated database", () => {
		let scratch: ScratchSchema;
		let seed: Seed;
		beforeAll(async () => {
			scratch = await createScratchSchema("wic_fresh");
			await applySchema(scratch.client);
			seed = await seedWorkspace(scratch);
		});
		afterAll(async () => {
			await scratch.drop();
		});

		it("has no legacy tracker tables or trigger function", async () => {
			expect(await legacyTablesPresent(scratch)).toEqual([]);
			expect(await legacyFunctionPresent(scratch)).toBe(false);
		});

		it("has nullable column_id, the work-item columns and the unique key index", async () => {
			const columns = await scratch.client.query<{
				column_name: string;
				is_nullable: string;
			}>(
				"SELECT column_name, is_nullable FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'cards'",
				[scratch.schema],
			);
			const byName = new Map(
				columns.rows.map((c) => [c.column_name, c.is_nullable]),
			);
			expect(byName.get("column_id")).toBe("YES");
			for (const name of [
				"start_date",
				"end_date",
				"completed_at",
				"plan_position",
				"updated_at",
			]) {
				expect(byName.has(name)).toBe(true);
			}
			const index = await scratch.client.query<{ indexdef: string }>(
				"SELECT indexdef FROM pg_indexes WHERE schemaname = $1 AND indexname = 'uq_cards_workspace_key'",
				[scratch.schema],
			);
			expect(index.rows[0]?.indexdef).toMatch(
				/UNIQUE INDEX .* \(workspace_id, key_number\)/,
			);
		});

		it("accepts a column-less card", async () => {
			await expect(insertCard(scratch, seed, 999)).resolves.toBeTruthy();
		});

		it("rejects a duplicate (workspace_id, key_number) with 23505", async () => {
			await expect(insertCard(scratch, seed, 999)).rejects.toMatchObject({
				code: "23505",
			});
		});

		it("rejects a duplicate key even when the first row is soft-deleted", async () => {
			await insertCard(scratch, seed, 1000, "2026-01-01T00:00:00Z");
			await expect(insertCard(scratch, seed, 1000)).rejects.toMatchObject({
				code: "23505",
			});
		});

		it("allows multiple NULL keys", async () => {
			await insertCard(scratch, seed, null);
			await expect(insertCard(scratch, seed, null)).resolves.toBeTruthy();
		});
	});

	describe("when duplicate card keys pre-exist", () => {
		let scratch: ScratchSchema;
		let seed: Seed;
		beforeAll(async () => {
			scratch = await createScratchSchema("wic_dupes");
			await applySchema(scratch.client);
			seed = await seedWorkspace(scratch);
			await scratch.client.query("DROP INDEX uq_cards_workspace_key");
			await insertCard(scratch, seed, 7);
			await insertCard(scratch, seed, 7);
		});
		afterAll(async () => {
			await scratch.drop();
		});

		it("aborts loudly, creates no index and leaves rows unchanged", async () => {
			await expect(applySchema(scratch.client)).rejects.toThrow(
				`work-item-merge: duplicate card keys workspace=${seed.workspaceId} key=7`,
			);
			const index = await scratch.client.query(
				"SELECT 1 FROM pg_indexes WHERE schemaname = $1 AND indexname = 'uq_cards_workspace_key'",
				[scratch.schema],
			);
			expect(index.rows).toHaveLength(0);
			const cards = await scratch.client.query(
				"SELECT count(*)::int AS n FROM cards WHERE workspace_id = $1 AND key_number = 7",
				[seed.workspaceId],
			);
			expect(cards.rows[0].n).toBe(2);
		});
	});

	describe("when applied twice", () => {
		let scratch: ScratchSchema;
		beforeAll(async () => {
			scratch = await createScratchSchema("wic_twice");
		});
		afterAll(async () => {
			await scratch.drop();
		});

		const snapshot = async () => {
			const columns = await scratch.client.query(
				"SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = $1 ORDER BY table_name, column_name",
				[scratch.schema],
			);
			const indexes = await scratch.client.query(
				"SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 ORDER BY indexname",
				[scratch.schema],
			);
			return { columns: columns.rows, indexes: indexes.rows };
		};

		it("is a no-op the second time and never recreates the legacy tables", async () => {
			await applySchema(scratch.client);
			const before = await snapshot();
			await expect(applySchema(scratch.client)).resolves.toBeUndefined();
			expect(await snapshot()).toEqual(before);
			expect(await legacyTablesPresent(scratch)).toEqual([]);
			expect(await legacyFunctionPresent(scratch)).toBe(false);
		});
	});

	describe("on a merged database with legacy tables", () => {
		const scratches: ScratchSchema[] = [];
		afterEach(async () => {
			for (const scratch of scratches.splice(0)) await scratch.drop();
		});

		async function mergedDatabase(): Promise<{
			scratch: ScratchSchema;
			seed: Seed;
		}> {
			const scratch = await createScratchSchema("wic_legacy");
			scratches.push(scratch);
			await applySchema(scratch.client);
			return { scratch, seed: await seedWorkspace(scratch) };
		}

		it("drops the legacy tables and trigger function when every row was migrated", async () => {
			const { scratch, seed } = await mergedDatabase();
			const cardId = await insertCard(scratch, seed, 41);
			await createLegacyTables(scratch, seed, {
				migratedToId: cardId,
				copyEvents: true,
			});

			await expect(applySchema(scratch.client)).resolves.toBeUndefined();

			expect(await legacyTablesPresent(scratch)).toEqual([]);
			expect(await legacyFunctionPresent(scratch)).toBe(false);
			const card = await scratch.client.query(
				"SELECT key_number FROM cards WHERE id = $1",
				[cardId],
			);
			expect(card.rows[0].key_number).toBe(41);
		});

		it.each<[string, (cardId: number) => LegacyRow]>([
			["migrated_to_id is NULL", () => ({ migratedToId: null })],
			[
				"migrated_to_id points at no card",
				() => ({ migratedToId: 2_000_000_000, copyEvents: false }),
			],
			[
				"an event has no card_events copy",
				(cardId) => ({ migratedToId: cardId, copyEvents: false }),
			],
			[
				"the migrated_to_id column is missing",
				() => ({ noMigratedColumn: true }),
			],
		])("refuses and drops nothing when %s", async (_label, row) => {
			const { scratch, seed } = await mergedDatabase();
			const cardId = await insertCard(scratch, seed, 41);
			await createLegacyTables(scratch, seed, row(cardId));

			await expect(applySchema(scratch.client)).rejects.toThrow(
				"work-item-contract: unmigrated tracker rows",
			);

			expect(await legacyTablesPresent(scratch)).toEqual(
				[...LEGACY_TABLES].sort(),
			);
			expect(await legacyFunctionPresent(scratch)).toBe(true);
		});

		const ev = (
			item: boolean,
			type: string,
			at: string,
			payload: Record<string, unknown> = {},
		): LegacyEvent => ({ item, type, at, payload });
		const T1 = "2026-01-05T00:00:00Z";
		const released = (itemId: number, title = "Phase 1") => ({
			title,
			released: [{ itemId, projectId: 3 }],
		});

		it.each<
			[
				string,
				(cardId: number) => { events: LegacyEvent[]; copies: LegacyEvent[] },
			]
		>([
			[
				"two item-less events share a key but differ in payload and only one is copied",
				() => ({
					events: [
						ev(false, "tracker_project_created", T1, { title: "A" }),
						ev(false, "tracker_project_created", T1, { title: "B" }),
					],
					copies: [ev(false, "tracker_project_created", T1, { title: "A" })],
				}),
			],
			[
				"two identical item events have a single copy",
				() => ({
					events: [
						ev(true, "tracker_item_updated", T1, { field: "status" }),
						ev(true, "tracker_item_updated", T1, { field: "status" }),
					],
					copies: [ev(true, "tracker_item_updated", T1, { field: "status" })],
				}),
			],
			[
				"an item event copy has a different payload",
				() => ({
					events: [ev(true, "tracker_item_updated", T1, { field: "status" })],
					copies: [ev(true, "tracker_item_updated", T1, { field: "title" })],
				}),
			],
			[
				"a deleted-phase copy differs outside the rewritten released list",
				(cardId) => ({
					events: [ev(false, "tracker_phase_deleted", T1, released(41, "Old"))],
					copies: [
						ev(false, "tracker_phase_deleted", T1, released(cardId, "New")),
					],
				}),
			],
		])("refuses and drops nothing when %s", async (_label, build) => {
			const { scratch, seed } = await mergedDatabase();
			const cardId = await insertCard(scratch, seed, 41);
			await createLegacyTables(scratch, seed, {
				migratedToId: cardId,
				copyEvents: true,
				...build(cardId),
			});

			await expect(applySchema(scratch.client)).rejects.toThrow(
				"work-item-contract: unmigrated tracker rows",
			);
			expect(await legacyTablesPresent(scratch)).toEqual(
				[...LEGACY_TABLES].sort(),
			);
		});

		it("renames task history once after verifying the legacy copies", async () => {
			const { scratch, seed } = await mergedDatabase();
			const cardId = await insertCard(scratch, seed, 41);
			const events = [
				ev(true, "tracker_item_created", T1, { title: "First" }),
				ev(true, "tracker_item_updated", T1, { changed: ["title"] }),
				ev(true, "tracker_item_updated", T1, { changed: ["title"] }),
				ev(false, "tracker_item_deleted", T1),
				ev(false, "tracker_project_created", T1),
			];
			await createLegacyTables(scratch, seed, {
				migratedToId: cardId,
				copyEvents: true,
				events,
				copies: [...events, ev(true, "move", T1, { cardTitle: "First" })],
			});
			const read = async () =>
				(
					await scratch.client.query(
						"SELECT * FROM card_events WHERE workspace_id = $1 ORDER BY id",
						[seed.workspaceId],
					)
				).rows;
			const verbs = [
				"create",
				"update",
				"update",
				"delete",
				"tracker_project_created",
				"move",
			];
			const expected = (await read()).map((row, index) => ({
				...row,
				event_type: verbs[index],
				board_visible: index >= 4,
			}));
			expect(expected).toHaveLength(verbs.length);
			for (let pass = 0; pass < 2; pass++) {
				await applySchema(scratch.client);
				expect(await read()).toEqual(expected);
			}
		});

		it("drops when duplicates are each copied, released ids were remapped and later events exist", async () => {
			const { scratch, seed } = await mergedDatabase();
			const cardId = await insertCard(scratch, seed, 41);
			const dup = ev(true, "tracker_item_updated", T1, { field: "status" });
			await createLegacyTables(scratch, seed, {
				migratedToId: cardId,
				copyEvents: true,
				events: [
					dup,
					dup,
					ev(false, "tracker_phase_deleted", T1, released(41)),
				],
				copies: [
					dup,
					dup,
					ev(false, "tracker_phase_deleted", T1, released(cardId)),
					ev(true, "tracker_item_updated", "2026-02-01T00:00:00Z", {
						field: "title",
					}),
				],
			});

			await expect(applySchema(scratch.client)).resolves.toBeUndefined();
			expect(await legacyTablesPresent(scratch)).toEqual([]);
		});
	});
});
