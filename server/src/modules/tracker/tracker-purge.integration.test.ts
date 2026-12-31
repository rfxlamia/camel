// #559: what was deleted 30 days ago loses its content and files for good.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-purge.integration.test.ts
import { writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import * as path from "node:path";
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
	SCHEMA: `purge_${process.pid}_${Date.now()}`,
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
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	addRow,
	attach,
	rowsOf,
	stored,
	trash,
	useFolder,
} from "./purge-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";
import { purgeTrash } from "./tracker-purge.js";
import { STORE_ID_FILE } from "./tracker-purge-store.js";

const h = createSubtaskHarness(55910, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

let scratch: ScratchSchema;
let folder: Awaited<ReturnType<typeof useFolder>>;

beforeAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	scratch = await createScratchSchema("purge", { schema: SCHEMA });
	await applySchema(scratch.client);
});
beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("DELETE FROM attachment_store");
	folder = await useFolder();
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

const card = async (title: string) => (await h.task(title)).id;
const done = {
	purged: 0,
	attachmentsRemoved: 0,
	filesFailed: 0,
	projectsPurged: 0,
	projectsFailed: false,
	stopped: null,
};
const storeRows = async () =>
	(await q("SELECT id FROM attachment_store")).length;
const has = (file: string) => folder.storage.has(file);

/** A deleted card with two images, and a live one with its own. */
async function seeded() {
	const old = await card("Old");
	const live = await card("Live");
	const images = [
		await attach(folder.storage, old),
		await attach(folder.storage, old),
	];
	const kept = [
		await attach(folder.storage, live),
		await attach(folder.storage, live),
		await attach(folder.storage, live),
	];
	await trash(old);
	return { old, live, images, kept };
}

run("what the purge takes", () => {
	it("takes what was deleted 30 days ago and nothing younger or live", async () => {
		const due = await card("Due");
		const young = await card("Young");
		const live = await card("Live");
		await trash(due, "30 days 1 minute");
		await trash(young, "29 days 23 hours 59 minutes");
		// As before #557: no group, no earlier time.
		await q("UPDATE cards SET delete_group = NULL WHERE id = $1", [due]);
		expect(await purgeTrash()).toEqual({ ...done, purged: 1 });
		expect(await stored(due)).toMatchObject({
			title: "Deleted item",
			description: "",
			purged_at: expect.any(Date),
		});
		expect((await stored(young)).title).toBe("Young");
		expect((await stored(live)).title).toBe("Live");
		expect(await purgeTrash()).toEqual(done);
	});

	it("leaves a deleted card of an agent board", async () => {
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			VALUES ($1, $2, 'x') RETURNING id`,
			[h.fx.workspaceId, h.fx.member.id],
		);
		const column = await h.insertColumn("Agent");
		await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
			column,
			board.id,
		]);
		const id = await card("Agent card");
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [id, column]);
		await trash(id);
		expect(await purgeTrash()).toEqual(done);
		expect((await stored(id)).title).toBe("Agent card");
	});

	it("removes comments, checklist, links, attachment rows and files", async () => {
		const { old, live, images, kept } = await seeded();
		for (const id of [old, live]) {
			await q("UPDATE cards SET description = 'secret' WHERE id = $1", [id]);
			await q(
				`INSERT INTO card_comments (card_id, workspace_id, author_id, body)
				VALUES ($1, $2, $3, 'secret')`,
				[id, h.fx.workspaceId, h.fx.member.id],
			);
			await q(
				`INSERT INTO card_checklist_items (card_id, workspace_id, title, position)
				VALUES ($1, $2, 'secret', 1)`,
				[id, h.fx.workspaceId],
			);
		}
		await q(
			`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
			VALUES ($1, $2, $3)`,
			[live, old, h.project],
		);
		expect(await purgeTrash()).toEqual({
			...done,
			purged: 1,
			attachmentsRemoved: 2,
		});
		expect((await stored(old)).description).toBe("");
		for (const table of [
			"card_comments",
			"card_checklist_items",
			"attachments",
		]) {
			expect(await rowsOf(table, old)).toBe(0);
		}
		expect(await q("SELECT * FROM tracker_dependencies")).toEqual([]);
		for (const pair of images) {
			expect(await has(pair.thumbnailPath)).toBe(false);
			expect(await has(pair.originalPath)).toBe(false);
		}
		expect((await stored(live)).description).toBe("secret");
		expect(await rowsOf("card_comments", live)).toBe(1);
		expect(await rowsOf("card_checklist_items", live)).toBe(1);
		expect(await rowsOf("attachments", live)).toBe(3);
		for (const pair of kept) expect(await has(pair.originalPath)).toBe(true);
	});

	it("drains more than one batch", async () => {
		await q(
			`INSERT INTO cards (title, position, column_id, workspace_id, status_id, deleted_at)
			SELECT 'Bulk', n, $1, $2, $3, now() - interval '40 days'
			FROM generate_series(1, 120) AS n`,
			[h.fx.columnId, h.fx.workspaceId, h.fx.statusId],
		);
		expect((await purgeTrash()).purged).toBe(120);
	});
});

run("an archived project (#564)", () => {
	const p = createProjectLifecycleHarness(
		h,
		createProjectMoveHarness(h, vi.fn()),
	);

	it("loses only what was deleted before, and passes a second migration", async () => {
		const f = await p.fullProject({ own: true });
		// Turns the new Phases into Epics, so the later run has nothing to do.
		// A Task cannot follow its Phase while it has an Epic of its own.
		await q("UPDATE cards SET phase_id = NULL WHERE epic_id IS NOT NULL");
		await applySchema(scratch.client);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [f.sub.id]);
		await trash(f.board.id);
		await attach(folder.storage, f.board.id);
		await p.archived();
		const { purged, stopped } = await purgeTrash({ acceptMissing: true });
		expect({ purged, stopped }).toEqual({ purged: 1, stopped: null });
		expect((await stored(f.board.id)).title).toBe("Deleted item");
		expect((await stored(f.sub.id)).title).toBe("Colours");
		expect((await stored(f.loose.id)).title).toBe("Palette");

		const before = await p.projectRows();
		await applySchema(scratch.client);
		expect(await p.projectRows()).toEqual(before);
	});
});

run("after a purge", () => {
	const restore = (key: string, body: object = {}) =>
		h.post(`/trash/${key}/restore`, body);
	const gone = "This item was deleted permanently and cannot be restored.";

	it("neither lists nor restores the item, and the database refuses it", async () => {
		const item = await h.task("Gone");
		await trash(item.id);
		await purgeTrash();
		expect((await h.get("/trash")).body.entries).toEqual([]);
		const res = await restore(item.key);
		expect([res.status, res.body.error]).toEqual([404, gone]);
		expect((await restore("CW-999999")).body.error).toBe("Not found");
		await expect(
			q("UPDATE cards SET deleted_at = NULL WHERE id = $1", [item.id]),
		).rejects.toThrow("cards_purged_deleted");
	});

	it("brings back a younger Subtask of a purged Task as a Task", async () => {
		const task = await h.task("Parent");
		const sub = await h.subtask(task.key);
		await trash(sub.id, "1 day");
		await trash(task.id);
		await purgeTrash();
		const asked = await restore(sub.key);
		expect(asked.body.code).toBe("restore");
		const res = await restore(sub.key, { confirm: asked.body.restore.token });
		expect(res.status).toBe(200);
		expect((await h.stored(sub.id)).item_type).toBe("task");
	});

	it("never restores a part of a group the purge has started on", async () => {
		const first = await h.task("First");
		const second = await h.task("Second");
		await q("UPDATE cards SET deleted_at = now() WHERE id = ANY($1)", [
			[first.id, second.id],
		]);
		await q("UPDATE cards SET purged_at = now() WHERE id = $1", [second.id]);
		const res = await restore(first.key, { group: true });
		expect(res.status).toBe(404);
		expect(res.body.error).toContain("Part of this group");
		expect((await h.stored(first.id)).deleted_at).not.toBeNull();
	});

	it("leaves a card that a restore holds, and takes it in a later run", async () => {
		const item = await card("Held");
		await trash(item);
		const holder = await pool.connect();
		try {
			await holder.query("BEGIN");
			await holder.query(
				"SELECT 1 FROM cards WHERE id = $1 FOR NO KEY UPDATE",
				[item],
			);
			expect((await purgeTrash()).purged).toBe(0);
		} finally {
			await holder.query("ROLLBACK");
			holder.release();
		}
		expect((await purgeTrash()).purged).toBe(1);
	});

	it("answers a restore that loses against a purge", async () => {
		const item = await h.task("Raced");
		// Still restorable as the restore starts; the purge commits first.
		await trash(item.id, "29 days");
		const res = await during(
			[["UPDATE cards SET purged_at = now() WHERE id = $1", [item.id]]],
			() => restore(item.key),
			{ waits: false },
		);
		expect([res.status, res.body.error]).toEqual([404, gone]);
	});
});

run("files", () => {
	it("finishes a run that stopped between files and rows", async () => {
		const { old, images } = await seeded();
		const real = folder.storage.removeFile.bind(folder.storage);
		vi.spyOn(folder.storage, "removeFile").mockImplementation(async (file) => {
			await real(file);
			throw Object.assign(new Error("stop"), { code: "EIO" });
		});
		expect(await purgeTrash()).toMatchObject({ purged: 1, filesFailed: 2 });
		expect(await rowsOf("attachments", old)).toBe(2);
		vi.mocked(folder.storage.removeFile).mockRestore();
		expect(await purgeTrash()).toEqual({ ...done, attachmentsRemoved: 2 });
		expect(await rowsOf("attachments", old)).toBe(0);
		for (const pair of images)
			expect(await has(pair.thumbnailPath)).toBe(false);
	});

	it("keeps the row of a file that cannot be removed", async () => {
		const { old, images } = await seeded();
		const real = folder.storage.removeFile.bind(folder.storage);
		vi.spyOn(folder.storage, "removeFile").mockImplementation(async (file) => {
			if (file === images[0].originalPath) {
				throw Object.assign(new Error("no"), { code: "EPERM" });
			}
			await real(file);
		});
		expect(await purgeTrash()).toMatchObject({
			filesFailed: 1,
			attachmentsRemoved: 1,
		});
		expect(await rowsOf("attachments", old)).toBe(1);
		expect(await has(images[0].originalPath)).toBe(true);
	});

	it("keeps a file that a kept card uses, and removes the other of the pair", async () => {
		const { old, live, images } = await seeded();
		await addRow(live, images[0].thumbnailPath, "shared/own");
		// Deleted too, but still restorable, so its files are still its own.
		await trash(live, "1 day");
		expect((await purgeTrash()).attachmentsRemoved).toBe(2);
		expect(await has(images[0].thumbnailPath)).toBe(true);
		expect(await has(images[0].originalPath)).toBe(false);
		expect(await rowsOf("attachments", old)).toBe(0);
	});

	it("removes no file from a folder that changed since the run began", async () => {
		const { old } = await seeded();
		const failing = vi
			.spyOn(folder.storage, "removeFile")
			.mockRejectedValue(Object.assign(new Error("no"), { code: "EIO" }));
		await purgeTrash(); // the card is purged, its rows are still queued
		failing.mockReset();
		let asked = 0;
		const result = await purgeTrash({
			shouldStop: () => {
				// The second question comes just before the first removal.
				if (++asked === 2) {
					writeFileSync(path.join(folder.root, STORE_ID_FILE), "other");
				}
				return false;
			},
		});
		expect(result.stopped).toBe("wrong_folder");
		expect(failing).not.toHaveBeenCalled();
		expect(await rowsOf("attachments", old)).toBe(2);
	});

	it("removes no row once the folder is no longer the same", async () => {
		const { old, images } = await seeded();
		const real = folder.storage.removeFile.bind(folder.storage);
		vi.spyOn(folder.storage, "removeFile").mockImplementation(async (file) => {
			await real(file);
			await writeFile(path.join(folder.root, STORE_ID_FILE), "other");
		});
		expect(await purgeTrash()).toMatchObject({ stopped: "wrong_folder" });
		expect(await rowsOf("attachments", old)).toBe(2);
		expect(await has(images[1].originalPath)).toBe(true);
	});
});

run("the folder guard", () => {
	const untouched = async (id: number) => {
		expect((await stored(id)).title).toBe("Old");
		expect((await stored(id)).purged_at).toBeNull();
		expect(await rowsOf("attachments", id)).toBeGreaterThan(0);
	};

	it("writes the folder id once and then requires it", async () => {
		await seeded();
		await purgeTrash();
		expect(await storeRows()).toBe(1);
		expect(await has(STORE_ID_FILE)).toBe(true);
		const next = await card("Old");
		await attach(folder.storage, next);
		await trash(next);
		await writeFile(path.join(folder.root, STORE_ID_FILE), "other");
		expect((await purgeTrash()).stopped).toBe("wrong_folder");
		await folder.storage.removeFile(STORE_ID_FILE);
		expect((await purgeTrash({ acceptMissing: true })).stopped).toBe(
			"wrong_folder",
		);
		await untouched(next);
	});

	it.each([
		false,
		true,
	])("refuses an empty folder on the first run, accepting missing files: %s", async (acceptMissing) => {
		const { old } = await seeded();
		await folder.remove();
		folder = await useFolder();
		expect((await purgeTrash({ acceptMissing })).stopped).toBe(
			"files_missing_first_run",
		);
		await untouched(old);
		expect(await storeRows()).toBe(0);
		expect(await has(STORE_ID_FILE)).toBe(false);
	});

	it("refuses a folder that is not there", async () => {
		const { old } = await seeded();
		await folder.remove();
		expect((await purgeTrash()).stopped).toBe("folder_unavailable");
		await untouched(old);
	});

	it("needs more than half of the sampled files on the first run", async () => {
		const id = await card("Old");
		await attach(folder.storage, id);
		await addRow(id, "lost/a", "lost/b");
		await trash(id);
		expect((await purgeTrash()).stopped).toBe("files_missing_first_run");
		expect((await purgeTrash({ acceptMissing: true })).purged).toBe(1);
	});

	it("writes no folder id without an attachment to compare with, and says so", async () => {
		const info = vi.spyOn(logger, "info");
		const id = await card("Old");
		await trash(id);
		await folder.remove();
		expect((await purgeTrash()).purged).toBe(1);
		expect(await storeRows()).toBe(0);
		expect(info).toHaveBeenCalledWith(
			expect.stringContaining("no folder id written"),
		);
	});

	it.each([
		[1, null],
		[2, "files_missing_batch"],
	])("with %i lost attachments in a batch, stops: %s", async (lost, stopped) => {
		const live = await card("Live");
		for (let i = 0; i < 4; i++) await attach(folder.storage, live);
		await purgeTrash(); // gives the folder its id
		const id = await card("Old");
		for (let i = 0; i < lost; i++) await addRow(id, `lost/${i}a`, `lost/${i}b`);
		await trash(id);
		const result = await purgeTrash();
		expect(result.stopped).toBe(stopped);
		expect(result.purged).toBe(stopped ? 0 : 1);
		if (stopped) await untouched(id);
	});
});
