// Integration test: after the T7 merge copy, card_events holds tracker item events
// (card_id -> column-less card) and item-less project/phase/vocabulary events.
// GET /activity (board feed) must hide every tracker_* type and keep board output.
//
// The rows are seeded with raw SQL shaped exactly like the copy output, so the
// test needs no migration run.
//
// Requires PostgreSQL. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/activity/activity-feed-merged.integration.test.ts
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { getWorkItemEvents } from "../../lib/work-item-events.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { activityRouter } from "./activity.js";

const { mockCurrentUser } = vi.hoisted(() => ({
	mockCurrentUser: {
		id: 32020,
		username: "p3-merged-actor",
		displayName: "P3 Merged Actor",
	},
}));

const WORKSPACE_ID = 3202;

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

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use((req, _res, next) => {
	req.user = mockCurrentUser;
	next();
});
app.use("/workspaces/:workspaceId", activityRouter);
app.use(createErrorHandler());

async function idFor(sql: string, values: unknown[]): Promise<number> {
	return (await pool.query<{ id: number }>(sql, values)).rows[0]!.id;
}

async function cleanup(): Promise<void> {
	for (const t of ["card_events", "cards", "columns", "tracker_vocabularies"]) {
		await pool.query(`DELETE FROM ${t} WHERE workspace_id = $1`, [
			WORKSPACE_ID,
		]);
	}
	await pool.query("DELETE FROM workspace_members WHERE workspace_id = $1", [
		WORKSPACE_ID,
	]);
	await pool.query("DELETE FROM workspaces WHERE id = $1", [WORKSPACE_ID]);
}

async function insertEvent(
	eventType: string,
	cardId: number | null,
	payload: Record<string, unknown>,
	columnId: number | null = null,
	boardVisible = true,
): Promise<void> {
	await pool.query(
		`INSERT INTO card_events
			(workspace_id, card_id, actor_id, event_type, payload, from_column_id, to_column_id, board_visible)
		 VALUES ($1, $2, $3, $4, $5::jsonb, $6, $6, $7)`,
		[
			WORKSPACE_ID,
			cardId,
			mockCurrentUser.id,
			eventType,
			JSON.stringify(payload),
			columnId,
			boardVisible,
		],
	);
}

async function seedMerged() {
	await cleanup();
	await pool.query(
		"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, $3, 'test') ON CONFLICT (id) DO NOTHING",
		[mockCurrentUser.id, mockCurrentUser.username, mockCurrentUser.displayName],
	);
	await pool.query(
		"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'P3 Merged WS', $2, false)",
		[WORKSPACE_ID, mockCurrentUser.id],
	);
	await pool.query(
		"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
		[WORKSPACE_ID, mockCurrentUser.id],
	);
	await seedTrackerVocabulary(db, WORKSPACE_ID);
	const statusId = await idFor(
		"SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'status' LIMIT 1",
		[WORKSPACE_ID],
	);
	const columnId = await idFor(
		"INSERT INTO columns (workspace_id, title, position) VALUES ($1, 'Todo', 1024) RETURNING id",
		[WORKSPACE_ID],
	);
	const boardCardId = await idFor(
		"INSERT INTO cards (workspace_id, column_id, title, position, status_id, key_number) VALUES ($1, $2, 'Board card', 1024, $3, 1) RETURNING id",
		[WORKSPACE_ID, columnId, statusId],
	);
	const columnLessId = await idFor(
		"INSERT INTO cards (workspace_id, column_id, title, position, status_id, key_number) VALUES ($1, NULL, 'Tracker item', 2048, $2, 2) RETURNING id",
		[WORKSPACE_ID, statusId],
	);
	await insertEvent("create", boardCardId, { cardTitle: "Board card" });
	await insertEvent("move", boardCardId, { cardTitle: "Board card" }, columnId);
	// Shaped like the T7 copy output.
	await insertEvent("create", columnLessId, { title: "T" }, null, false);
	await insertEvent("update", columnLessId, {}, null, false);
	await insertEvent("delete", columnLessId, { title: "T" }, null, false);
	await insertEvent("tracker_vocabulary_created", null, { name: "Status" });
	await insertEvent("tracker_project_created", null, { title: "Roadmap" });
	await insertEvent("tracker_phase_deleted", null, { title: "Phase 1" });
}

beforeEach(async () => {
	await cleanup();
});

afterAll(async () => {
	await cleanup();
	await pool.query("DELETE FROM users WHERE id = $1", [mockCurrentUser.id]);
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GET /activity after merge copy",
	() => {
		it("hides every tracker_* event and keeps board events unchanged", async () => {
			await seedMerged();

			const res = await request(app).get(
				`/workspaces/${WORKSPACE_ID}/activity`,
			);

			expect(res.status).toBe(200);
			const events = res.body.events as {
				type: string;
				cardTitle: string | null;
			}[];
			expect(events.map((e) => e.type)).toEqual(["move", "create"]);
			for (const e of events) {
				expect(e.type.startsWith("tracker_")).toBe(false);
				expect(e.cardTitle).toBe("Board card");
			}
		});

		it("keeps every entry after delete and conversion, without the deleted title (#555)", async () => {
			await seedMerged();
			const card = await idFor(
				"SELECT id FROM cards WHERE workspace_id = $1 AND key_number = 1",
				[WORKSPACE_ID],
			);
			// A second board card, to delete first and convert after.
			const other = await idFor(
				`INSERT INTO cards (workspace_id, column_id, title, position, status_id, key_number)
				 SELECT workspace_id, column_id, 'Other card', 3072, status_id, 3 FROM cards WHERE id = $1
				 RETURNING id`,
				[card],
			);
			await insertEvent("comment_added", card, { commentId: 1 });
			await insertEvent("checklist_item_renamed", other, {
				itemId: 1,
				title: "Other card step",
				previousTitle: "Other card draft",
			});
			await insertEvent("create", other, { cardTitle: "Other card" });
			// An entry of a live item that names another card.
			const live = await idFor(
				"SELECT id FROM cards WHERE workspace_id = $1 AND key_number = 2",
				[WORKSPACE_ID],
			);
			await insertEvent("tracker_dependency_added", live, {
				predecessorId: other,
				successorId: live,
				cardTitle: "Tracker item",
				predecessorTitle: "Other card",
			});
			// After a rename, the current title differs from the recorded ones.
			await pool.query(
				"UPDATE cards SET title = title || ', renamed' WHERE id = ANY($1)",
				[[card, other]],
			);
			const project = await idFor(
				"INSERT INTO tracker_projects (workspace_id, name, position) VALUES ($1, 'P', 1) RETURNING id",
				[WORKSPACE_ID],
			);
			const feeds = async () => {
				const base = `/workspaces/${WORKSPACE_ID}/activity`;
				const board = await request(app).get(base);
				const unified = await request(app).get(`${base}/unified`);
				expect([board.status, unified.status]).toEqual([200, 200]);
				return { board: board.body, unified: unified.body };
			};
			type Entry = { id: number; type?: string; source?: string };
			// The entries that were there before any deletion, without their titles.
			const entries = (all: Awaited<ReturnType<typeof feeds>>, ids: number[]) =>
				[...all.board.events, ...all.unified.events]
					.filter((e: Entry) => ids.includes(e.id))
					.map((e: Entry) => [e.id, e.type, e.source]);
			const item = async () =>
				JSON.stringify(await getWorkItemEvents(db, WORKSPACE_ID, 2));
			// As the Board deletes a card: its entry names no card.
			const removeFromBoard = (id: number) =>
				pool.query(
					`WITH gone AS (
						UPDATE cards SET deleted_at = now() WHERE id = $1
						RETURNING workspace_id, column_id, title
					)
					INSERT INTO card_events (workspace_id, actor_id, event_type, payload, from_column_id)
					SELECT workspace_id, $2, 'delete', jsonb_build_object('cardTitle', title), column_id
					FROM gone`,
					[id, mockCurrentUser.id],
				);
			// Past the rules that fix a card's type until #556 and #557.
			const change = (set: string, id: number) =>
				pool.query(
					`BEGIN;
					 ALTER TABLE cards DISABLE TRIGGER cards_check_epic;
					 UPDATE cards SET ${set} WHERE id = ${id};
					 SET CONSTRAINTS ALL IMMEDIATE;
					 ALTER TABLE cards ENABLE TRIGGER cards_check_epic;
					 COMMIT`,
				);
			const toEpic = (id: number) =>
				change(
					`item_type = 'epic', column_id = NULL, project_id = ${project}`,
					id,
				);
			const before = await feeds();
			const ids = [...before.board.events, ...before.unified.events].map(
				(e: Entry) => e.id,
			);

			await toEpic(card);
			await removeFromBoard(other);
			const first = await feeds();
			expect(entries(first, ids)).toEqual(entries(before, ids));
			expect(JSON.stringify(first)).not.toContain("Other card");
			expect(JSON.stringify(first)).toContain("Board card, renamed");
			expect(first.board.events[0]).toMatchObject({
				type: "delete",
				cardTitle: null,
			});
			expect(await item()).not.toContain("Other card");
			expect(await item()).toContain("Tracker item");

			await change("deleted_at = now()", card);
			await toEpic(other);
			const second = await feeds();
			expect(entries(second, ids)).toEqual(entries(before, ids));
			expect(JSON.stringify(second)).not.toContain("Other card");
			expect(JSON.stringify(second)).not.toContain("Board card");
			expect(await item()).not.toContain("Other card");

			// A restored card shows its titles again.
			await change("deleted_at = NULL", card);
			await change("deleted_at = NULL", other);
			const restored = await feeds();
			expect({
				board: restored.board.events.slice(1),
				unified: restored.unified.events,
			}).toEqual({
				board: before.board.events,
				unified: before.unified.events,
			});
			expect(restored.board.events[0]).toMatchObject({
				type: "delete",
				cardTitle: "Other card, renamed",
			});
			expect(await item()).toContain("Other card");

			// A card destroyed for good takes its title along.
			await pool.query("DELETE FROM cards WHERE id = $1", [other]);
			expect(JSON.stringify(await feeds())).not.toContain("Other card");
			expect(await item()).not.toContain("Other card");
		});

		it("keeps the source of an entry written as the card left the board (#555)", async () => {
			await seedMerged();
			const card = await idFor(
				"SELECT id FROM cards WHERE workspace_id = $1 AND key_number = 1",
				[WORKSPACE_ID],
			);
			const project = await idFor(
				"INSERT INTO tracker_projects (workspace_id, name, position) VALUES ($1, 'P', 1) RETURNING id",
				[WORKSPACE_ID],
			);
			// One statement, so the entry and the deletion carry the same time.
			await pool.query(
				`WITH gone AS (
					UPDATE cards SET deleted_at = now() WHERE id = $1 RETURNING id, workspace_id
				)
				INSERT INTO card_events (workspace_id, card_id, actor_id, event_type, payload)
				SELECT workspace_id, id, $2, 'delete', '{}' FROM gone`,
				[card, mockCurrentUser.id],
			);
			await pool.query(
				`BEGIN;
				 ALTER TABLE cards DISABLE TRIGGER cards_check_epic;
				 UPDATE cards SET item_type = 'epic', column_id = NULL, project_id = ${project} WHERE id = ${card};
				 SET CONSTRAINTS ALL IMMEDIATE;
				 ALTER TABLE cards ENABLE TRIGGER cards_check_epic;
				 COMMIT`,
			);

			const res = await request(app).get(
				`/workspaces/${WORKSPACE_ID}/activity/unified`,
			);

			const entry = res.body.events.find(
				(e: { eventType: string; source: string }) =>
					e.eventType === "delete" && e.source !== "tracker",
			);
			expect(entry?.source).toBe("board");
		});
	},
);
