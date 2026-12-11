// #237 item 5 (K1): card checklist API against a real database.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/checklist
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
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2380;
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

let fx: CollabFixture;
const listPath = (cardId: number, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}/cards/${cardId}/checklist`;
const itemPath = (cardId: number, itemId: number, ws = fx.workspaceId) =>
	`${listPath(cardId, ws)}/${itemId}`;

async function eventsFor(cardId: number) {
	const { rows } = await pool.query(
		"SELECT event_type, payload FROM card_events WHERE card_id = $1 ORDER BY id",
		[cardId],
	);
	return rows;
}

async function cardVersion(cardId: number): Promise<number> {
	const { rows } = await pool.query("SELECT version FROM cards WHERE id = $1", [
		cardId,
	]);
	return rows[0].version;
}

/** Sends the card's current version unless the body sets its own. */
async function withVersion(cardId: number, body: object) {
	return { version: await cardVersion(cardId), ...body };
}

const post = async (cardId: number, body: object, ws?: number) =>
	request(app)
		.post(listPath(cardId, ws))
		.send(await withVersion(cardId, body));
const patch = async (cardId: number, itemId: number, body: object) =>
	request(app)
		.patch(itemPath(cardId, itemId))
		.send(await withVersion(cardId, body));
const del = async (cardId: number, itemId: number, body: object = {}) =>
	request(app)
		.delete(itemPath(cardId, itemId))
		.send(await withVersion(cardId, body));

async function addItem(cardId: number, title: string) {
	const res = await post(cardId, { title });
	expect(res.status).toBe(201);
	return res.body as { id: number; title: string; done: boolean };
}

beforeEach(async () => {
	fx = await setupCollabFixture(BASE);
	Object.assign(currentUser, fx.member);
	vi.clearAllMocks();
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
});

describe.skipIf(!process.env.RUN_INTEGRATION)("card checklist API", () => {
	it("adds, lists in order, checks, renames and removes items", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const a = await addItem(cardId, "  First ");
		expect(a).toEqual({
			id: expect.any(Number),
			cardId,
			title: "First",
			done: false,
			position: expect.any(Number),
			createdAt: expect.any(String),
			cardVersion: expect.any(Number),
		});
		const b = await addItem(cardId, "Second");

		const checked = await patch(cardId, b.id, { done: true, title: "Second!" });
		expect(checked.status).toBe(200);
		expect(checked.body).toMatchObject({ done: true, title: "Second!" });

		const list = await request(app).get(listPath(cardId));
		expect(list.status).toBe(200);
		expect(
			list.body.items.map((i: { title: string; done: boolean }) => [
				i.title,
				i.done,
			]),
		).toEqual([
			["First", false],
			["Second!", true],
		]);

		const removed = await del(cardId, a.id);
		expect(removed.status).toBe(200);
		expect(removed.body).toEqual({ cardVersion: expect.any(Number) });
		const after = await request(app).get(listPath(cardId));
		expect(after.body.items.map((i: { id: number }) => i.id)).toEqual([b.id]);
		// The list says which card version its items belong to.
		expect(after.body.cardVersion).toBe(removed.body.cardVersion);
		expect(after.body.cardVersion).toBe(await cardVersion(cardId));
	});

	it("records one event per add, rename, check, uncheck and remove", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const item = await addItem(cardId, "Task");
		await patch(cardId, item.id, { title: "Renamed" });
		await patch(cardId, item.id, { done: false });
		await patch(cardId, item.id, { done: true, title: "Final" });
		await patch(cardId, item.id, { done: true });
		await patch(cardId, item.id, { done: false });
		await del(cardId, item.id);
		expect(await eventsFor(cardId)).toEqual([
			{
				event_type: "checklist_item_added",
				payload: { itemId: item.id, title: "Task" },
			},
			{
				event_type: "checklist_item_renamed",
				payload: { itemId: item.id, title: "Renamed", previousTitle: "Task" },
			},
			{
				event_type: "checklist_item_renamed",
				payload: { itemId: item.id, title: "Final", previousTitle: "Renamed" },
			},
			{
				event_type: "checklist_item_checked",
				payload: { itemId: item.id, title: "Final" },
			},
			{
				event_type: "checklist_item_unchecked",
				payload: { itemId: item.id, title: "Final" },
			},
			{
				event_type: "checklist_item_removed",
				payload: { itemId: item.id, title: "Final" },
			},
		]);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			fx.workspaceId,
			expect.objectContaining({ type: "card.updated", cardId }),
		);
		expect(mockPublishEvent).toHaveBeenCalledTimes(7);
	});

	it.each([
		["post empty title", "post", { title: "" }],
		["post long title", "post", { title: "x".repeat(501) }],
		["patch empty", "patch", {}],
		["patch non-boolean done", "patch", { done: "yes" }],
		["patch blank title", "patch", { title: "   " }],
	])("answers 400 for %s", async (_label, method, payload) => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const item = await addItem(cardId, "Keep");
		const res =
			method === "post"
				? await post(cardId, payload)
				: await patch(cardId, item.id, payload);
		expect(res.status).toBe(400);
		expect(typeof res.body.error).toBe("string");
	});

	it("answers 400 for invalid ids", async () => {
		expect((await request(app).get(listPath(0))).status).toBe(400);
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		expect(
			(
				await request(app)
					.patch(`${listPath(cardId)}/abc`)
					.send({ done: true })
			).status,
		).toBe(400);
	});

	it("answers 404 for foreign, deleted and column-less cards, other cards' items and non-members", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const other = await insertCard(fx.workspaceId, fx.columnId);
		const otherItem = await addItem(other, "Other");
		const foreign = await insertCard(fx.foreignWorkspaceId, fx.foreignColumnId);
		const columnless = await insertCard(fx.workspaceId, null);
		const deleted = await insertCard(fx.workspaceId, fx.columnId);
		await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [
			deleted,
		]);

		for (const id of [foreign, columnless, deleted]) {
			expect((await request(app).get(listPath(id))).status).toBe(404);
			expect((await post(id, { title: "x" })).status).toBe(404);
		}
		expect((await patch(cardId, otherItem.id, { done: true })).status).toBe(
			404,
		);
		expect((await del(cardId, otherItem.id)).status).toBe(404);

		Object.assign(currentUser, fx.outsider);
		expect((await request(app).get(listPath(cardId))).status).toBe(404);
		expect((await post(cardId, { title: "x" })).status).toBe(404);
	});

	it("bumps the card version on each change and returns it", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const start = await cardVersion(cardId);
		const added = await post(cardId, { title: "One" });
		expect(added.body.cardVersion).toBe(start + 1);
		const checked = await patch(cardId, added.body.id, { done: true });
		expect(checked.body.cardVersion).toBe(start + 2);
		// Nothing changes, so the version stays.
		const same = await patch(cardId, added.body.id, { done: true });
		expect(same.status).toBe(200);
		expect(same.body.cardVersion).toBe(start + 2);
		const removed = await del(cardId, added.body.id);
		expect(removed.body.cardVersion).toBe(start + 3);
		expect(await cardVersion(cardId)).toBe(start + 3);
	});

	it("answers 409 for a stale card version and writes nothing", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const item = await addItem(cardId, "Keep");
		const stale = (await cardVersion(cardId)) - 1;
		const before = await eventsFor(cardId);
		mockPublishEvent.mockClear();

		const conflict = {
			error: "Someone else updated this card first.",
			code: "version_conflict",
		};
		const added = await post(cardId, { title: "Late", version: stale });
		expect(added.status).toBe(409);
		expect(added.body).toEqual(conflict);
		const toggled = await patch(cardId, item.id, {
			done: true,
			version: stale,
		});
		expect(toggled.status).toBe(409);
		const removed = await del(cardId, item.id, { version: stale });
		expect(removed.status).toBe(409);

		const list = await request(app).get(listPath(cardId));
		expect(list.body.items).toEqual([
			expect.objectContaining({ id: item.id, title: "Keep", done: false }),
		]);
		expect(await eventsFor(cardId)).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	});

	it.each([
		["missing", {}],
		["zero", { version: 0 }],
		["fractional", { version: 1.5 }],
	])("answers 400 for a %s version", async (_label, version) => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId);
		const res = await request(app)
			.post(listPath(cardId))
			.send({ title: "x", ...version });
		expect(res.status).toBe(400);
	});

	it("puts checklist counts on the board card and the work item", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId, "Counted");
		await pool.query("UPDATE cards SET key_number = 9001 WHERE id = $1", [
			cardId,
		]);
		const a = await addItem(cardId, "One");
		await addItem(cardId, "Two");
		await patch(cardId, a.id, { done: true });

		const board = await request(app).get(
			`/api/workspaces/${fx.workspaceId}/board`,
		);
		const card = board.body.columns
			.flatMap((c: { cards: { id: number }[] }) => c.cards)
			.find((c: { id: number }) => c.id === cardId);
		expect(card.checklist).toEqual({ done: 1, total: 2 });

		const items = await request(app).get(
			`/api/workspaces/${fx.workspaceId}/tracker/items`,
		);
		expect(items.status).toBe(200);
		const item = items.body.find((i: { id: number }) => i.id === cardId);
		expect(item).toBeDefined();
		expect(item.checklist).toEqual({ done: 1, total: 2 });
	});
});
