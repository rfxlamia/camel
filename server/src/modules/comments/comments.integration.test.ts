// #237 item 1 (A1, A2): card comments API against a real database.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/comments
import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPublishEvent, currentUser } = vi.hoisted(() => ({
	mockPublishEvent: vi.fn(),
	currentUser: { id: 0, username: "", displayName: "" },
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
	clearPresence: vi.fn(),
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
import { domainBus, EVENTS } from "../../events.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2370;
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

let fx: CollabFixture;
const path = (cardId: number, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}/cards/${cardId}/comments`;

beforeEach(async () => {
	fx = await setupCollabFixture(BASE);
	Object.assign(currentUser, fx.member);
	vi.clearAllMocks();
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
});

describe.skipIf(!process.env.RUN_INTEGRATION)("card comments API", () => {
	it("creates a comment and lists the card's comments oldest first", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const first = await request(app)
			.post(path(cardId))
			.send({ body: "  First note  " });
		expect(first.status).toBe(201);
		expect(first.body).toEqual({
			id: expect.any(Number),
			cardId,
			body: "First note",
			author: {
				id: fx.member.id,
				username: fx.member.username,
				displayName: fx.member.displayName,
			},
			attachments: [],
			createdAt: expect.any(String),
		});
		await request(app).post(path(cardId)).send({ body: "Second" });

		const list = await request(app).get(path(cardId));
		expect(list.status).toBe(200);
		expect(list.body.comments.map((c: { body: string }) => c.body)).toEqual([
			"First note",
			"Second",
		]);
	});

	it("records one comment_added event and publishes comment.created", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const res = await request(app).post(path(cardId)).send({ body: "Hi" });
		const events = await pool.query(
			`SELECT event_type, payload, actor_id FROM card_events WHERE card_id = $1`,
			[cardId],
		);
		expect(events.rows).toEqual([
			{
				event_type: "comment_added",
				payload: { commentId: res.body.id },
				actor_id: fx.member.id,
			},
		]);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			fx.workspaceId,
			expect.objectContaining({ type: "comment.created", cardId }),
		);
	});

	it.each([
		["empty", { body: "" }],
		["whitespace", { body: "   " }],
		["too long", { body: "x".repeat(5001) }],
		["missing", {}],
	])("rejects a %s body with a 400 error", async (_label, payload) => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const res = await request(app).post(path(cardId)).send(payload);
		expect(res.status).toBe(400);
		expect(typeof res.body.error).toBe("string");
		const count = await pool.query(
			"SELECT count(*)::int AS n FROM card_comments WHERE card_id = $1",
			[cardId],
		);
		expect(count.rows[0].n).toBe(0);
	});

	it("answers 404 for a non-member and for cards outside the workspace", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const foreign = await insertCard(fx.foreignWorkspaceId, fx.foreignColumnId);
		const columnless = await insertCard(fx.workspaceId, null);
		const deleted = await insertCard(fx.workspaceId, fx.columnId);
		await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [
			deleted,
		]);

		for (const id of [foreign, columnless, deleted]) {
			expect((await request(app).get(path(id))).status).toBe(404);
			expect(
				(await request(app).post(path(id)).send({ body: "x" })).status,
			).toBe(404);
		}

		Object.assign(currentUser, fx.outsider);
		expect((await request(app).get(path(cardId))).status).toBe(404);
		expect(
			(await request(app).post(path(cardId)).send({ body: "x" })).status,
		).toBe(404);
	});

	it("puts each card's comment count on the board response", async () => {
		const busy = await insertCard(fx.workspaceId, fx.columnId, "Busy");
		const quiet = await insertCard(fx.workspaceId, fx.columnId, "Quiet");
		await request(app).post(path(busy)).send({ body: "one" });
		await request(app).post(path(busy)).send({ body: "two" });
		const res = await request(app).get(
			`/api/workspaces/${fx.workspaceId}/board`,
		);
		expect(res.status).toBe(200);
		const cards = res.body.columns.flatMap(
			(c: { cards: { id: number; commentCount: number }[] }) => c.cards,
		);
		const count = (id: number) =>
			cards.find((c: { id: number }) => c.id === id)?.commentCount;
		expect(count(busy)).toBe(2);
		expect(count(quiet)).toBe(0);
	});

	it("puts each card's two newest comments on the board, oldest first (#271)", async () => {
		const busy = await insertCard(fx.workspaceId, fx.columnId, "Busy");
		const quiet = await insertCard(fx.workspaceId, fx.columnId, "Quiet");
		await request(app).post(path(busy)).send({ body: "one" });
		await request(app).post(path(busy)).send({ body: "two" });
		await request(app)
			.post(path(busy))
			.send({ body: `@ana ${"x".repeat(300)}` });
		const res = await request(app).get(
			`/api/workspaces/${fx.workspaceId}/board`,
		);
		const cards = res.body.columns.flatMap(
			(c: { cards: { id: number }[] }) => c.cards,
		);
		const recent = (id: number) =>
			cards.find((c: { id: number }) => c.id === id)?.recentComments;
		const shown = recent(busy);
		expect(shown).toHaveLength(2);
		expect(shown[0]).toMatchObject({
			body: "two",
			truncated: false,
			imageCount: 0,
			author: {
				id: fx.member.id,
				username: fx.member.username,
				displayName: fx.member.displayName,
			},
		});
		expect(shown[1].body).toHaveLength(280);
		expect(shown[1].body.startsWith("@ana x")).toBe(true);
		expect(shown[1].truncated).toBe(true);
		expect(Date.parse(shown[1].createdAt)).not.toBeNaN();
		expect(recent(quiet)).toEqual([]);
	});

	it("shows a comment whose author was deleted with no author (#271)", async () => {
		const card = await insertCard(fx.workspaceId, fx.columnId, "Orphan");
		// Synthetic row: author_id is ON DELETE SET NULL, so a deleted account
		// leaves exactly this behind.
		await pool.query(
			`INSERT INTO card_comments (card_id, workspace_id, author_id, body, attachment_ids)
			 VALUES ($1, $2, NULL, 'left behind', '{7,8}')`,
			[card, fx.workspaceId],
		);
		const res = await request(app).get(
			`/api/workspaces/${fx.workspaceId}/board`,
		);
		const found = res.body.columns
			.flatMap((c: { cards: { id: number }[] }) => c.cards)
			.find((c: { id: number }) => c.id === card);
		expect(found.recentComments).toEqual([
			expect.objectContaining({
				body: "left behind",
				author: null,
				imageCount: 2,
			}),
		]);
	});

	it("emits comment:created for notifications after the comment is saved", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId, "Ping");
		const seen: unknown[] = [];
		const listener = (e: unknown) => seen.push(e);
		domainBus.on(EVENTS.COMMENT_CREATED, listener);
		try {
			const res = await request(app)
				.post(path(cardId))
				.send({ body: "hey @x" });
			expect(seen).toEqual([
				{
					type: EVENTS.COMMENT_CREATED,
					workspaceId: fx.workspaceId,
					actorId: fx.member.id,
					payload: {
						cardId,
						cardTitle: "Ping",
						commentId: res.body.id,
						body: "hey @x",
						actorDisplayName: fx.member.displayName,
					},
				},
			]);
		} finally {
			domainBus.off(EVENTS.COMMENT_CREATED, listener);
		}
	});

	describe("image attachments (#237 B5)", () => {
		async function insertAttachment(cardId: number): Promise<number> {
			const { rows } = await pool.query(
				`INSERT INTO attachments
				   (card_id, mime_type, thumbnail_path, original_path,
				    thumbnail_size_bytes, original_size_bytes)
				 VALUES ($1, 'image/png', 'test/t.png', 'test/o.png', 10, 20)
				 RETURNING id`,
				[cardId],
			);
			return rows[0].id;
		}

		it("saves the comment's image ids and returns their thumbnails", async () => {
			const cardId = await insertCard(fx.workspaceId, fx.columnId);
			const a = await insertAttachment(cardId);
			const b = await insertAttachment(cardId);
			const res = await request(app)
				.post(path(cardId))
				.send({ body: "Look", attachmentIds: [b, a] });
			expect(res.status).toBe(201);
			const base = `/api/workspaces/${fx.workspaceId}/cards/${cardId}/attachments`;
			expect(res.body.attachments).toEqual([
				expect.objectContaining({
					id: b,
					thumbnailUrl: `${base}/${b}/thumbnail`,
					originalUrl: `${base}/${b}/original`,
					mimeType: "image/png",
				}),
				expect.objectContaining({ id: a }),
			]);

			await pool.query("DELETE FROM attachments WHERE id = $1", [b]);
			const list = await request(app).get(path(cardId));
			expect(list.status).toBe(200);
			expect(
				list.body.comments[0].attachments.map((x: { id: number }) => x.id),
			).toEqual([a]);
		});

		it("answers 400 for an image of another card and saves nothing", async () => {
			const cardId = await insertCard(fx.workspaceId, fx.columnId);
			const otherCard = await insertCard(fx.workspaceId, fx.columnId);
			const foreign = await insertAttachment(otherCard);
			const res = await request(app)
				.post(path(cardId))
				.send({ body: "Nope", attachmentIds: [foreign] });
			expect(res.status).toBe(400);
			expect(typeof res.body.error).toBe("string");
			const saved = await pool.query(
				`SELECT (SELECT count(*)::int FROM card_comments WHERE card_id = $1) AS comments,
				        (SELECT count(*)::int FROM card_events
				          WHERE card_id = $1 AND event_type = 'comment_added') AS events`,
				[cardId],
			);
			expect(saved.rows[0]).toEqual({ comments: 0, events: 0 });
		});
	});
});
