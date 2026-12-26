// #557: what a deletion stores for Trash, and whose title activity shows.
// Restore does not exist yet at this level, so it is a direct UPDATE.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/board/trash-deletion.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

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

import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { activityRouter } from "../activity/index.js";
import { cardsDeleteRouter } from "./cards-delete.js";
import { columnsRouter } from "./columns.js";

const BASE = 55700;
let fixture: CollabFixture;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use((req, _res, next) => {
	req.user = {
		...fixture.member,
		email: "",
		emailVerified: true,
		needsUsername: false,
	};
	next();
});
app.use("/workspaces/:workspaceId", activityRouter);
app.use("/workspaces/:workspaceId", cardsDeleteRouter);
app.use("/workspaces/:workspaceId", columnsRouter);
app.use(createErrorHandler());

const card = (title: string) => insertCard(BASE, fixture.columnId, title);

async function removeCard(id: number) {
	const res = await request(app).delete(`/workspaces/${BASE}/cards/${id}`);
	expect(res.status).toBe(204);
}

async function removeColumn() {
	// The fixture column is the only Backlog, which stays (#472).
	await insertSpareColumns(BASE);
	const res = await deleteColumnAndCards(
		app,
		`/workspaces/${BASE}/columns/${fixture.columnId}`,
	);
	expect(res.status).toBe(204);
}

/** Clears the deletion; a card of a retired column moves to a live one (#472). */
const restore = (...ids: number[]) =>
	pool.query(
		`UPDATE cards AS c SET deleted_at = NULL, column_id = (
		   SELECT live.id FROM columns AS live
		   WHERE live.workspace_id = c.workspace_id AND live.retired_at IS NULL
		   ORDER BY live.id <> c.column_id, live.position LIMIT 1
		 ) WHERE c.id = ANY($1)`,
		[ids],
	);

/** As a deletion before this change left its entry and row. */
async function deleteOldStyle(ids: number[]) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		await client.query(
			"ALTER TABLE cards DISABLE TRIGGER cards_group_deletion",
		);
		await client.query(
			"UPDATE cards SET deleted_at = now() WHERE id = ANY($1)",
			[ids],
		);
		for (const id of ids) {
			await client.query(
				`INSERT INTO card_events (workspace_id, actor_id, event_type, payload, from_column_id)
				 SELECT workspace_id, $2, 'delete', jsonb_build_object('cardTitle', title), column_id
				 FROM cards WHERE id = $1`,
				[id, fixture.member.id],
			);
		}
		// A Subtask has a deferred check, which would block the ALTER TABLE.
		await client.query("SET CONSTRAINTS ALL IMMEDIATE");
		await client.query("ALTER TABLE cards ENABLE TRIGGER cards_group_deletion");
		await client.query("COMMIT");
	} finally {
		await client.query("ROLLBACK").catch(() => undefined);
		client.release();
	}
}

/** The titles the deletion entries show, oldest first; null is hidden. */
async function deletionTitles(): Promise<(string | null)[]> {
	const res = await request(app).get(`/workspaces/${BASE}/activity`);
	expect(res.status).toBe(200);
	const events = res.body.events as {
		id: number;
		type: string;
		cardTitle: string | null;
		payload?: { columnTitle?: string };
	}[];
	return events
		.filter((e) => e.type === "delete")
		.sort((a, b) => a.id - b.id)
		.map((e) => e.cardTitle);
}

async function stored(id: number) {
	const { rows } = await pool.query(
		`SELECT delete_group, deleted_at IS NOT NULL AS deleted,
		   old_deleted_at IS NOT NULL AS old
		 FROM cards WHERE id = $1`,
		[id],
	);
	return rows[0] as {
		delete_group: string | null;
		deleted: boolean;
		old: boolean;
	};
}

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	fixture = await setupCollabFixture(BASE);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
});

describe.skipIf(!process.env.RUN_INTEGRATION)("deletion groups", () => {
	it("gives one group to a column's cards and another to a later deletion", async () => {
		const [a, b] = [await card("A"), await card("B")];
		await removeColumn();
		await pool.query("UPDATE columns SET retired_at = NULL WHERE id = $1", [
			fixture.columnId,
		]);
		const c = await insertCard(BASE, fixture.columnId, "C");
		await removeCard(c);

		const group = (await stored(a)).delete_group;
		expect(group).not.toBeNull();
		expect((await stored(b)).delete_group).toBe(group);
		expect((await stored(c)).delete_group).not.toBeNull();
		expect((await stored(c)).delete_group).not.toBe(group);

		await restore(a);
		expect(await stored(a)).toEqual({
			delete_group: null,
			deleted: false,
			old: false,
		});
		expect((await stored(b)).delete_group).toBe(group);
	});

	it("keeps the time of a deletion without a group when it is restored", async () => {
		const a = await card("A");
		await deleteOldStyle([a]);
		await restore(a);
		expect(await stored(a)).toEqual({
			delete_group: null,
			deleted: false,
			old: true,
		});
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("titles of deleted cards", () => {
	it("shows again only the restored card of a deleted column", async () => {
		const [a] = [await card("A"), await card("B"), await card("C")];
		await removeColumn();
		// The column deletion's own entry has no card title.
		expect((await deletionTitles()).filter(Boolean)).toEqual([]);

		await restore(a);
		expect((await deletionTitles()).filter(Boolean)).toEqual(["A"]);

		await removeCard(a);
		expect((await deletionTitles()).filter(Boolean)).toEqual([]);
	});

	it("shows the title of an older deletion after its restore, a Subtask too", async () => {
		const task = await card("Task");
		const sub = await card("Sub");
		// A placed Subtask: the guard against changing a parent is not under test.
		await pool.query("ALTER TABLE cards DISABLE TRIGGER cards_check_subtask");
		await pool.query("ALTER TABLE cards DISABLE TRIGGER cards_check_epic");
		await pool.query(
			"UPDATE cards SET item_type = 'subtask', parent_id = $2 WHERE id = $1",
			[sub, task],
		);
		await pool.query("ALTER TABLE cards ENABLE TRIGGER cards_check_epic");
		await pool.query("ALTER TABLE cards ENABLE TRIGGER cards_check_subtask");
		await deleteOldStyle([sub]);
		await deleteOldStyle([task]);
		expect(await deletionTitles()).toEqual([null, null]);

		await restore(task);
		expect(await deletionTitles()).toEqual([null, "Task"]);
		await restore(sub);
		expect(await deletionTitles()).toEqual(["Sub", "Task"]);
	});

	it("tells apart the cards of an older column deletion", async () => {
		const ids = [
			await card("Same"),
			await card("Same"),
			await card("Other"),
			await card("Third"),
		];
		await deleteOldStyle(ids);
		await restore(ids[2]!);
		expect(await deletionTitles()).toEqual([null, null, "Other", null]);
		// Equal titles stay hidden until both cards are back.
		await restore(ids[0]!);
		expect(await deletionTitles()).toEqual([null, null, "Other", null]);
		await removeCard(ids[2]!);
		expect((await deletionTitles()).filter(Boolean)).toEqual([]);
		await restore(ids[1]!);
		expect((await deletionTitles()).filter(Boolean)).toEqual(["Same", "Same"]);
	});
});
