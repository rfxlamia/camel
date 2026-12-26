// #559: when the purge runs: off, dry run, on, one at a time, and stopping.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-purge-job.integration.test.ts
import { readdir } from "node:fs/promises";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const { currentUser, SCHEMA } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	SCHEMA: `purge_job_${process.pid}_${Date.now()}`,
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

import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { logger } from "../../lib/logger.js";
import {
	addRow,
	attach,
	rowsOf,
	stored,
	trash,
	useFolder,
} from "./purge-harness.test-support.js";
import { createSubtaskHarness, q } from "./subtask-harness.test-support.js";
import { startTrashPurge } from "./tracker-purge-job.js";

const h = createSubtaskHarness(55940, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);
const HOUR = 60 * 60 * 1000;

let scratch: ScratchSchema;
let folder: Awaited<ReturnType<typeof useFolder>>;
let logged: unknown[][];

beforeAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	scratch = await createScratchSchema("purge_job", { schema: SCHEMA });
	await applySchema(scratch.client);
});
beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("DELETE FROM attachment_store");
	folder = await useFolder();
	logged = [];
	for (const level of ["info", "warn", "error"] as const) {
		vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => {
			logged.push(args);
		});
	}
});
afterEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	vi.restoreAllMocks();
	await folder.remove();
});
afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await scratch.drop();
	await pool.end();
});

/** A card due for the purge, with a comment and an image. */
async function due(title = "Secret title") {
	const id = (await h.task(title)).id;
	await q(
		`INSERT INTO card_comments (card_id, workspace_id, author_id, body)
		VALUES ($1, $2, $3, 'secret')`,
		[id, h.fx.workspaceId, h.fx.member.id],
	);
	const image = await attach(folder.storage, id);
	await trash(id);
	return { id, image };
}

const bulk = (count: number) =>
	q(
		`INSERT INTO cards (title, position, column_id, workspace_id, status_id, deleted_at)
		SELECT 'Bulk', n, $1, $2, $3, now() - interval '40 days'
		FROM generate_series(1, $4::int) AS n`,
		[h.fx.columnId, h.fx.workspaceId, h.fx.statusId, count],
	);
const purgedCount = async () =>
	(await q("SELECT id FROM cards WHERE purged_at IS NOT NULL")).length;

const snapshot = async () => ({
	cards: await q("SELECT * FROM cards ORDER BY id"),
	comments: await q("SELECT * FROM card_comments ORDER BY id"),
	events: await q("SELECT * FROM card_events ORDER BY id"),
	attachments: await q("SELECT * FROM attachments ORDER BY id"),
	store: await q("SELECT * FROM attachment_store"),
	files: (await readdir(folder.root, { recursive: true })).sort(),
});

async function runOnce(env: NodeJS.ProcessEnv) {
	const job = startTrashPurge(env);
	await job.settled();
	await job.stop();
}

run("the switch", () => {
	it.each([
		undefined,
		"",
		"ON",
		"true",
		"off",
	])("is off for %j", async (value) => {
		const { id } = await due();
		const connect = vi.spyOn(pool, "connect");
		const interval = vi.spyOn(globalThis, "setInterval");
		startTrashPurge({ TRASH_PURGE: value });
		expect(connect).not.toHaveBeenCalled();
		expect(interval).not.toHaveBeenCalledWith(expect.any(Function), HOUR);
		expect((await stored(id)).purged_at).toBeNull();
		expect(logged.length).toBe(value ? 1 : 0);
	});

	it("purges at startup and again at every interval when on", async () => {
		const first = await due();
		const job = startTrashPurge({ TRASH_PURGE: "on" }, 50);
		await job.settled();
		expect((await stored(first.id)).purged_at).not.toBeNull();
		const second = await due();
		await vi.waitFor(async () =>
			expect((await stored(second.id)).purged_at).not.toBeNull(),
		);
		await job.stop();
		expect(logged).toContainEqual([
			expect.objectContaining({ purged: 1 }),
			"trash purge: run finished",
		]);
	});

	it("counts and changes nothing on a dry run", async () => {
		const { image } = await due();
		await due();
		await folder.storage.removeFile(image.originalPath);
		const before = await snapshot();
		await runOnce({ TRASH_PURGE: "dry-run" });
		expect(await snapshot()).toEqual(before);
		expect(logged).toContainEqual([
			expect.objectContaining({
				folder: "would_adopt",
				cards: 2,
				comments: 2,
				checklistItems: 0,
				dependencies: 0,
				attachments: 2,
				files: 4,
				missingFiles: 1,
				notifications: 0,
				baselines: 0,
			}),
			"trash purge: dry run",
		]);
	});

	it("says on a dry run which batch would stop a run", async () => {
		const live = (await h.task("Live")).id;
		for (let i = 0; i < 4; i++) await attach(folder.storage, live);
		const id = (await h.task("Lost")).id;
		for (const n of [1, 2]) await addRow(id, `lost/${n}a`, `lost/${n}b`);
		await trash(id);
		await runOnce({ TRASH_PURGE: "dry-run" });
		await runOnce({
			TRASH_PURGE: "dry-run",
			TRASH_PURGE_ACCEPT_MISSING_FILES: "true",
		});
		expect(logged.map(([counts]) => (counts as any).stopsAtBatch)).toEqual([
			1,
			null,
		]);
	});

	it('accepts missing files only when the variable is "true"', async () => {
		const { id } = await due();
		await addRow(id, "lost/a", "lost/b");
		for (const value of [undefined, "false", "1"]) {
			await runOnce({
				TRASH_PURGE: "on",
				TRASH_PURGE_ACCEPT_MISSING_FILES: value,
			});
			expect((await stored(id)).purged_at).toBeNull();
		}
		await runOnce({
			TRASH_PURGE: "on",
			TRASH_PURGE_ACCEPT_MISSING_FILES: "true",
		});
		expect((await stored(id)).purged_at).not.toBeNull();
	});

	it("logs counts and codes, never a title or a path", async () => {
		const { image } = await due();
		vi.spyOn(folder.storage, "removeFile").mockRejectedValue(
			Object.assign(new Error(`cannot remove ${image.originalPath}`), {
				code: "EPERM",
			}),
		);
		await runOnce({ TRASH_PURGE: "on" });
		const text = JSON.stringify(logged);
		expect(text).toContain("EPERM");
		expect(text).not.toContain("Secret title");
		expect(text).not.toContain(image.originalPath);
		expect(text).not.toContain(folder.root);
	});
});

run("one run at a time", () => {
	it("does nothing while another process holds the lock", async () => {
		const { id } = await due();
		const holder = await pool.connect();
		try {
			await holder.query(
				"SELECT pg_advisory_lock(hashtextextended('trash-purge', 0))",
			);
			await runOnce({ TRASH_PURGE: "on" });
			expect((await stored(id)).purged_at).toBeNull();
		} finally {
			holder.release(true);
		}
	});

	it("stops before the next batch", async () => {
		await bulk(120);
		const job = startTrashPurge({ TRASH_PURGE: "on" });
		await job.stop();
		expect(await purgedCount()).toBeLessThanOrEqual(50);
		await runOnce({ TRASH_PURGE: "on" });
		expect(await purgedCount()).toBe(120);
	});

	it("stops between files", async () => {
		const first = await due();
		const second = await due();
		const real = folder.storage.removeFile.bind(folder.storage);
		let job: ReturnType<typeof startTrashPurge> | undefined;
		vi.spyOn(folder.storage, "removeFile").mockImplementation(async (file) => {
			void job?.stop();
			await real(file);
		});
		job = startTrashPurge({ TRASH_PURGE: "on" });
		await job.settled();
		expect(
			(await rowsOf("attachments", first.id)) +
				(await rowsOf("attachments", second.id)),
		).toBe(1);
	});

	it("changes nothing in a batch that fails, and takes it next time", async () => {
		const { id } = await due();
		await q(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS
			$$ BEGIN RAISE EXCEPTION 'no'; END $$`);
		await q(`CREATE TRIGGER refuse BEFORE UPDATE OF purged_at ON cards
			FOR EACH ROW EXECUTE FUNCTION refuse()`);
		try {
			await runOnce({ TRASH_PURGE: "on" });
			expect(await rowsOf("card_comments", id)).toBe(1);
			expect((await stored(id)).title).toBe("Secret title");
		} finally {
			await q("DROP TRIGGER refuse ON cards");
			await q("DROP FUNCTION refuse()");
		}
		await runOnce({ TRASH_PURGE: "on" });
		expect(await rowsOf("card_comments", id)).toBe(0);
	});

	it("lets a Board write finish while a batch is held open", async () => {
		const live = (await h.task("Live")).id;
		const { id } = await due();
		const holder = await pool.connect();
		let job: ReturnType<typeof startTrashPurge> | undefined;
		try {
			await holder.query("BEGIN");
			await holder.query(
				"SELECT 1 FROM card_comments WHERE card_id = $1 FOR UPDATE",
				[id],
			);
			job = startTrashPurge({ TRASH_PURGE: "on" });
			await vi.waitFor(async () =>
				expect(
					await q(
						`SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'
						AND query ILIKE '%delete from "card_comments"%'`,
					),
				).toHaveLength(1),
			);
			await q(
				"UPDATE cards SET position = position + 1, version = version + 1 WHERE id = $1",
				[live],
			);
			await holder.query("COMMIT");
			await job.settled();
		} finally {
			await holder.query("ROLLBACK");
			holder.release();
			await job?.stop();
		}
		expect((await stored(id)).purged_at).not.toBeNull();
	});
});
