// Requires an already-running PostgreSQL service. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/db/full-migration.integration.test.ts
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "./pool.js";

const schemaSql = readFileSync(
	new URL("./schema.sql", import.meta.url),
	"utf8",
);
const agentSchemaSql = readFileSync(
	new URL("./agent-schema.sql", import.meta.url),
	"utf8",
);
const chatSchemaSql = readFileSync(
	new URL("./chat-schema.sql", import.meta.url),
	"utf8",
);
const runIntegration = Boolean(process.env.RUN_INTEGRATION);
const schemaName = `full_migration_${process.pid}_${randomUUID().replaceAll("-", "")}`;
const quotedSchema = `"${schemaName}"`;
const existingSchemaName = `${schemaName}_existing`;
const existingQuotedSchema = `"${existingSchemaName}"`;

type Client = Awaited<ReturnType<typeof pool.connect>>;
type Slot = "backlog" | "todo" | "in_progress" | "done" | "canceled";
type Card = {
	title: string;
	column_id: number;
	status_id: number | null;
	status_slot: Slot | null;
	key_number: number | null;
	started_at: string | null;
	done_at: string | null;
	deleted_at: string | null;
};
type Fixture = {
	workspaceId: number;
	before: Card[];
	expected: Record<string, readonly [Slot, number | null]>;
};
type ColumnData = { title: string; position: number; is_done: boolean };
type CardData = readonly [
	string,
	string,
	number | null,
	string | null,
	string | null,
];

const humanColumns: ColumnData[] = [
	{ title: "Human backlog", position: 100, is_done: false },
	{ title: "Human todo", position: 400, is_done: false },
	{ title: "Human in progress", position: 900, is_done: false },
	{ title: "Human done", position: 3000, is_done: true },
];
const agentColumns: ColumnData[] = [
	{ title: "Agent backlog", position: 200, is_done: false },
	{ title: "Agent todo", position: 800, is_done: false },
	{ title: "Agent in progress", position: 1600, is_done: false },
	{ title: "Agent done", position: 2500, is_done: true },
];
const oldStarted = "2026-02-02T03:04:05Z";
const oldDone = "2026-02-03T03:04:05Z";
const oldDeleted = "2026-02-04T03:04:05Z";
const freshStarted = "2026-01-02T03:04:05Z";
const freshDone = "2026-01-04T03:04:05Z";
const freshDeleted = "2026-01-05T03:04:05Z";
const freshCards: CardData[] = [
	["Fresh backlog", "fresh-live", null, null, null],
	["Fresh done", "fresh-deleted", null, freshDone, freshDeleted],
];
const existingCards: CardData[] = [
	["Human backlog", "human-live", null, null, null],
	["Human todo", "human-filled", 10, null, null],
	["Human in progress", "human-in-progress", null, null, null],
	["Human done", "human-deleted", null, oldDone, oldDeleted],
	["Agent backlog", "agent-live", null, null, null],
	["Agent todo", "agent-filled", 11, null, null],
	["Agent in progress", "agent-in-progress", null, null, null],
	["Agent done", "agent-deleted", null, oldDone, oldDeleted],
];
const freshExpected: Fixture["expected"] = {
	"fresh-live": ["backlog", 1],
	"fresh-deleted": ["done", null],
};
const existingExpected: Fixture["expected"] = {
	"human-live": ["backlog", 12],
	"human-filled": ["todo", 10],
	"human-in-progress": ["in_progress", 13],
	"human-deleted": ["done", null],
	"agent-live": ["backlog", 14],
	"agent-filled": ["todo", 11],
	"agent-in-progress": ["in_progress", 15],
	"agent-deleted": ["done", null],
};

const slotSeedIndex = schemaSql.indexOf("-- T2 slot seed/update");
const statusBackfillIndex = schemaSql.indexOf(
	"-- board-tracker unify backfill",
);
if (slotSeedIndex < 0 || statusBackfillIndex < 0) {
	throw new Error("schema.sql is missing the T2 migration markers");
}

const applySchemaBeforeSlotSeed = (client: Client) =>
	client.query(schemaSql.slice(0, slotSeedIndex));
const applySchemaSlotSeed = (client: Client) =>
	client.query(schemaSql.slice(slotSeedIndex, statusBackfillIndex));

async function applyCanonicalMigration(client: Client) {
	await client.query("BEGIN");
	try {
		await client.query(schemaSql);
		await client.query(agentSchemaSql);
		await client.query(chatSchemaSql);
		await client.query("COMMIT");
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}

async function withSchema<T>(
	fn: (client: Client) => Promise<T>,
	schema = quotedSchema,
) {
	const client = await pool.connect();
	try {
		await client.query(`SET search_path TO ${schema}, public`);
		return await fn(client);
	} finally {
		client.release();
	}
}

const row = async <T extends Record<string, unknown>>(
	client: Client,
	sql: string,
	values: unknown[],
) => (await client.query<T>(sql, values)).rows[0];

async function readCards(client: Client, workspaceId: number) {
	const result = await client.query<Card>(
		`SELECT card.title, card.column_id, card.status_id, vocabulary.slot AS status_slot,
		        card.key_number, card.started_at::text AS started_at,
		        card.done_at::text AS done_at, card.deleted_at::text AS deleted_at
		 FROM cards AS card LEFT JOIN tracker_vocabularies AS vocabulary
		   ON vocabulary.id = card.status_id AND vocabulary.kind = 'status'
		 WHERE card.workspace_id = $1 ORDER BY card.title`,
		[workspaceId],
	);
	return result.rows;
}

async function addColumns(
	client: Client,
	workspaceId: number,
	boardId: number | null,
	data: ColumnData[],
) {
	const json = JSON.stringify(data);
	const result = await client.query<{ id: number; title: string }>(
		boardId === null
			? `INSERT INTO columns (workspace_id, title, position, is_done)
			   SELECT $1, x.title, x.position, x.is_done
			   FROM json_to_recordset($2::json) AS x(title text, position double precision, is_done boolean)
			   RETURNING id, title`
			: `INSERT INTO columns (workspace_id, board_id, title, position, is_done)
			   SELECT $1, $3, x.title, x.position, x.is_done
			   FROM json_to_recordset($2::json) AS x(title text, position double precision, is_done boolean)
			   RETURNING id, title`,
		boardId === null ? [workspaceId, json] : [workspaceId, json, boardId],
	);
	return new Map(result.rows.map(({ title, id }) => [title, id]));
}

async function addCards(
	client: Client,
	workspaceId: number,
	columns: Map<string, number>,
	data: CardData[],
	startedAt = oldStarted,
) {
	const json = JSON.stringify(
		data.map(([column, title, keyNumber, doneAt, deletedAt]) => ({
			column_id: columns.get(column),
			title,
			key_number: keyNumber,
			started_at: startedAt,
			done_at: doneAt,
			deleted_at: deletedAt,
		})),
	);
	await client.query(
		`INSERT INTO cards
		 (workspace_id, column_id, title, position, key_number,
		  started_at, done_at, deleted_at)
		 SELECT $1, x.column_id, x.title, 1024, x.key_number,
		        x.started_at, x.done_at, x.deleted_at
		 FROM json_to_recordset($2::json) AS x(
		   column_id integer, title text, key_number integer,
		   started_at timestamptz, done_at timestamptz, deleted_at timestamptz
		 )`,
		[workspaceId, json],
	);
}

async function workspace(client: Client, name: string, counter: number) {
	const result = await row<{ id: number }>(
		client,
		`INSERT INTO workspaces (name, owner_user_id, tracker_key_counter)
		 VALUES ($1, (SELECT id FROM users ORDER BY id LIMIT 1), $2) RETURNING id`,
		[name, counter],
	);
	return result.id;
}

async function statusId(client: Client, workspaceId: number, slot: Slot) {
	const result = await row<{ id: number }>(
		client,
		`SELECT id FROM tracker_vocabularies
		 WHERE workspace_id = $1 AND kind = 'status' AND slot = $2`,
		[workspaceId, slot],
	);
	return result.id;
}

async function assertFinalStatusNotNull(client: Client, workspaceId: number) {
	const column = await row<{ id: number }>(
		client,
		"SELECT id FROM columns WHERE workspace_id = $1 ORDER BY id LIMIT 1",
		[workspaceId],
	);
	expect(column).toBeDefined();
	await expect(
		client.query(
			`INSERT INTO cards (workspace_id, column_id, title, position, key_number)
			 VALUES ($1, $2, 'post-migration-invalid', 1024, 999)`,
			[workspaceId, column!.id],
		),
	).rejects.toMatchObject({ code: "23502" });
}

async function assertMigrationArtifacts(client: Client) {
	const statusNullability = await row<{ is_nullable: string }>(
		client,
		`SELECT is_nullable FROM information_schema.columns
		 WHERE table_schema = current_schema()
		   AND table_name = 'cards' AND column_name = 'status_id'`,
		[],
	);
	expect(statusNullability?.is_nullable).toBe("NO");

	const tables = await client.query<{ table_name: string }>(
		`SELECT table_name FROM information_schema.tables
		 WHERE table_schema = current_schema()
		   AND table_name = ANY($1::text[])`,
		[["tracker_vocabularies", "agent_boards", "chat_threads", "chat_messages"]],
	);
	expect(tables.rows.map((entry) => entry.table_name).sort()).toEqual(
		[
			"agent_boards",
			"chat_messages",
			"chat_threads",
			"tracker_vocabularies",
		].sort(),
	);

	const statusSlotIndex = await row<{ indexname: string }>(
		client,
		`SELECT indexname FROM pg_indexes
		 WHERE schemaname = current_schema()
		   AND tablename = 'tracker_vocabularies'
		   AND indexdef ILIKE '%workspace_id%slot%'`,
		[],
	);
	expect(statusSlotIndex?.indexname).toBeTruthy();
}

function assertMigration(after: Card[], fixture: Fixture) {
	const byTitle = new Map(after.map((card) => [card.title, card]));
	expect(after).toHaveLength(Object.keys(fixture.expected).length);
	for (const [title, [slot, key]] of Object.entries(fixture.expected)) {
		const card = byTitle.get(title);
		expect(card).toBeDefined();
		expect(card?.status_id).toEqual(expect.any(Number));
		expect(card?.status_slot).toBe(slot);
		expect(card?.key_number).toBe(key);
	}
	const preserve = ({
		title,
		column_id,
		started_at,
		done_at,
		deleted_at,
	}: Card) => [title, column_id, started_at, done_at, deleted_at];
	expect(after.map(preserve)).toEqual(fixture.before.map(preserve));
}

async function counter(client: Client, workspaceId: number) {
	const result = await row<{ tracker_key_counter: number }>(
		client,
		`SELECT tracker_key_counter FROM workspaces WHERE id = $1`,
		[workspaceId],
	);
	return result!.tracker_key_counter;
}

async function setupFreshLegacy(client: Client): Promise<Fixture> {
	await applySchemaBeforeSlotSeed(client);
	await client.query(
		`INSERT INTO users (username, display_name, password_hash)
		 VALUES ('full-migration-owner', 'Full Migration Owner', 'test')`,
	);
	const workspaceId = await workspace(client, "full-migration-fresh", 0);
	const columns = await addColumns(client, workspaceId, null, [
		{ title: "Fresh backlog", position: 1024, is_done: false },
		{ title: "Fresh done", position: 2048, is_done: true },
	]);
	await addCards(client, workspaceId, columns, freshCards, freshStarted);
	const before = await readCards(client, workspaceId);
	await applyCanonicalMigration(client);
	await assertMigrationArtifacts(client);
	await assertFinalStatusNotNull(client, workspaceId);
	return { workspaceId, before, expected: freshExpected };
}

async function setupExistingLegacy(client: Client): Promise<Fixture> {
	await applySchemaBeforeSlotSeed(client);
	await client.query(
		`INSERT INTO users (username, display_name, password_hash)
		 VALUES ('full-migration-existing-owner', 'Full Migration Existing Owner', 'test')`,
	);
	const workspaceId = await workspace(client, "full-migration-existing", 4);
	await client.query(agentSchemaSql);
	await applySchemaSlotSeed(client);
	const board = await client.query<{ id: number }>(
		`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
		 VALUES ($1, (SELECT id FROM users ORDER BY id LIMIT 1), 'agent board') RETURNING id`,
		[workspaceId],
	);
	const human = await addColumns(client, workspaceId, null, humanColumns);
	const agent = await addColumns(
		client,
		workspaceId,
		board.rows[0]!.id,
		agentColumns,
	);
	const todo = await statusId(client, workspaceId, "todo");
	await addCards(
		client,
		workspaceId,
		new Map([...human, ...agent]),
		existingCards,
	);
	await client.query(
		`UPDATE cards SET status_id = $1
		 WHERE workspace_id = $2 AND title IN ('human-filled', 'agent-filled')`,
		[todo, workspaceId],
	);
	const before = await readCards(client, workspaceId);
	await applyCanonicalMigration(client);
	await assertMigrationArtifacts(client);
	await assertFinalStatusNotNull(client, workspaceId);
	return { workspaceId, before, expected: existingExpected };
}

async function assertRerun(
	client: Client,
	fixture: Fixture,
	first: Card[],
	firstCounter: number,
) {
	await applyCanonicalMigration(client);
	expect(await readCards(client, fixture.workspaceId)).toEqual(first);
	expect(await counter(client, fixture.workspaceId)).toBe(firstCounter);
}

describe.skipIf(!runIntegration)("canonical full migration", () => {
	let fresh: Fixture;

	beforeAll(async () => {
		await pool.query(`CREATE SCHEMA ${quotedSchema}`);
		await withSchema(async (client) => {
			fresh = await setupFreshLegacy(client);
		});
	});

	afterAll(async () => {
		await pool.query(`DROP SCHEMA IF EXISTS ${quotedSchema} CASCADE`);
		await pool.query(`DROP SCHEMA IF EXISTS ${existingQuotedSchema} CASCADE`);
		await pool.end();
	});

	it("applies schema.sql, agent-schema.sql, and chat-schema.sql in one transaction on a fresh schema", async () => {
		await withSchema(async (client) => {
			const first = await readCards(client, fresh.workspaceId);
			assertMigration(first, fresh);
			const firstCounter = await counter(client, fresh.workspaceId);
			expect(firstCounter).toBe(1);
			await assertRerun(client, fresh, first, firstCounter);
		});
	});

	it("migrates pre-unify human and agent boards and partial identity", async () => {
		await pool.query(`CREATE SCHEMA ${existingQuotedSchema}`);
		await withSchema(async (client) => {
			const fixture = await setupExistingLegacy(client);
			const first = await readCards(client, fixture.workspaceId);
			assertMigration(first, fixture);
			const firstCounter = await counter(client, fixture.workspaceId);
			expect(firstCounter).toBe(15);
			await assertRerun(client, fixture, first, firstCounter);
		}, existingQuotedSchema);
	});

	// Both on the schema that the first test migrated.
	it("gives a sprint of before estimates its place in the log (#410)", async () => {
		await withSchema(async (client) => {
			const project = await row<{ id: number }>(
				client,
				`INSERT INTO tracker_projects
				 (workspace_id, name, position, time_estimates_enabled)
				 VALUES ($1, 'Launch', 1, true) RETURNING id`,
				[fresh.workspaceId],
			);
			await client.query(
				`INSERT INTO tracker_sprints
				 (project_id, number, name, start_date, end_date, started_at, ended_at)
				 SELECT $1, n, 'S' || n, '2026-01-01', '2026-01-02', now(),
				        CASE n WHEN 1 THEN now() END
				 FROM generate_series(1, 2) AS n`,
				[project.id],
			);
			await client.query(
				`ALTER TABLE tracker_sprint_events
				   DROP COLUMN estimate_minutes, DROP COLUMN estimate_missing,
				   DROP CONSTRAINT tracker_sprint_events_kind_check,
				   ADD CONSTRAINT tracker_sprint_events_kind_check CHECK (kind IN (
				     'in_scope', 'added', 'removed', 'closed'))`,
			);
			await client.query(
				`INSERT INTO tracker_sprint_events
				 (sprint_id, card_id, workspace_name, title, kind)
				 SELECT s.id, 0, 'W', 'T', kind FROM tracker_sprints AS s,
				        unnest(ARRAY['in_scope', 'added', 'closed']) AS kind
				 WHERE s.project_id = $1 AND s.number = 1`,
				[project.id],
			);
			await applyCanonicalMigration(client);
			const { rows: events } = await client.query(
				`SELECT kind, estimate_minutes, estimate_missing
				 FROM tracker_sprint_events ORDER BY id`,
			);
			expect(events.map((event) => Object.values(event))).toEqual([
				["in_scope", null, 1],
				["added", null, 1],
				["closed", null, null],
			]);
			await client.query(
				"UPDATE tracker_sprint_events SET kind = 'estimated' WHERE kind = 'added'",
			);
			const { rows: sprints } = await client.query(
				"SELECT estimates_used FROM tracker_sprints ORDER BY number",
			);
			expect(sprints.map((sprint) => sprint.estimates_used)).toEqual([
				false,
				true,
			]);
		});
	});

	it("leaves projects of before on List and keeps Timeline on a rerun (#471)", async () => {
		await withSchema(async (client) => {
			const insert = (columns: string, values: string, name: string) =>
				row<{ id: number }>(
					client,
					`INSERT INTO tracker_projects (workspace_id, name, position${columns})
					 VALUES ($1, $2, 1${values}) RETURNING id`,
					[fresh.workspaceId, name],
				);
			await client.query(
				"ALTER TABLE tracker_projects DROP COLUMN default_view",
			);
			const before = await insert("", "", "Before entry view");
			await applyCanonicalMigration(client);
			const after = await insert(
				", default_view",
				", 'timeline'",
				"After entry view",
			);
			await applyCanonicalMigration(client);
			const { rows } = await client.query(
				`SELECT default_view FROM tracker_projects
				 WHERE id IN ($1, $2) ORDER BY id`,
				[before.id, after.id],
			);
			expect(rows.map((project) => project.default_view)).toEqual([
				null,
				"timeline",
			]);
		});
	});

	it("adds an empty description and keeps Overview as a shared default (#563)", async () => {
		await withSchema(async (client) => {
			await client.query(
				`ALTER TABLE tracker_projects
				   DROP COLUMN description,
				   DROP CONSTRAINT tracker_projects_default_view_check,
				   ADD CONSTRAINT tracker_projects_default_view_check
				     CHECK (default_view IN ('board', 'list', 'timeline', 'planning'))`,
			);
			const before = await row<{ id: number }>(
				client,
				`INSERT INTO tracker_projects (workspace_id, name, position, default_view)
				 VALUES ($1, 'Before description', 1, 'board') RETURNING id`,
				[fresh.workspaceId],
			);
			await applyCanonicalMigration(client);
			const added = await row<{
				default_view: string;
				description: string;
			}>(
				client,
				`SELECT default_view, description FROM tracker_projects WHERE id = $1`,
				[before.id],
			);
			expect(added).toEqual({ default_view: "board", description: "" });
			const nullable = await row<{ is_nullable: string }>(
				client,
				`SELECT is_nullable FROM information_schema.columns
				 WHERE table_schema = current_schema()
				   AND table_name = 'tracker_projects'
				   AND column_name = 'description'`,
				[],
			);
			expect(nullable.is_nullable).toBe("NO");
			await client.query(
				"UPDATE tracker_projects SET description = 'Keep' WHERE id = $1",
				[before.id],
			);
			const overview = await row<{ id: number }>(
				client,
				`INSERT INTO tracker_projects (workspace_id, name, position, default_view)
				 VALUES ($1, 'Overview default', 2, 'overview') RETURNING id`,
				[fresh.workspaceId],
			);
			await client.query(
				`ALTER TABLE tracker_projects
				   DROP CONSTRAINT tracker_projects_default_view_check,
				   ADD CONSTRAINT tracker_projects_default_view_check
				     CHECK (default_view IN ('board', 'list', 'timeline', 'planning', 'overview'))`,
			);
			await applyCanonicalMigration(client);
			await client.query(
				`INSERT INTO tracker_projects (workspace_id, name, position, default_view)
				 VALUES ($1, 'Reports default', 3, 'reports')`,
				[fresh.workspaceId],
			);
			const locked = await row<{ oid: string; def: string }>(
				client,
				`SELECT oid::text, pg_get_constraintdef(oid) AS def
				 FROM pg_constraint
				 WHERE conrelid = 'tracker_projects'::regclass
				   AND conname = 'tracker_projects_default_view_check'`,
				[],
			);
			expect(locked.def).toContain("overview");
			await applyCanonicalMigration(client);
			const again = await row<{ oid: string }>(
				client,
				`SELECT oid::text FROM pg_constraint
				 WHERE conrelid = 'tracker_projects'::regclass
				   AND conname = 'tracker_projects_default_view_check'`,
				[],
			);
			expect(again.oid).toBe(locked.oid);
			const { rows } = await client.query(
				`SELECT default_view, description FROM tracker_projects
				 WHERE id IN ($1, $2) ORDER BY id`,
				[before.id, overview.id],
			);
			expect(rows).toEqual([
				{ default_view: "board", description: "Keep" },
				{ default_view: "overview", description: "" },
			]);
		});
	});

	it("runs after changes whose log still waits for the commit (#410)", async () => {
		await withSchema(async (client) => {
			await client.query("BEGIN");
			await client.query(
				`INSERT INTO card_assignees (card_id, user_id)
				 SELECT c.id, u.id FROM cards AS c, users AS u LIMIT 1`,
			);
			await client.query(schemaSql);
			await client.query("ROLLBACK");
		});
	});
});
