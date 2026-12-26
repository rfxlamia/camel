// Integration test: a ticket can name only a card of its own workspace.
// Requires PostgreSQL. Gated behind RUN_INTEGRATION=1.
import "dotenv/config";
import express from "express";
import request from "supertest";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { seedTrackerVocabulary } from "../../../core/tracker-vocabulary-seed.js";
import { db } from "../../../db/kysely.js";
import { pool } from "../../../db/pool.js";
import { activityRouter } from "../../activity/index.js";
import { activityDeps } from "../service-deps-activity.js";
import { ticketIntakeRouter } from "./routes.js";

const { user, createLinearIssue, publishEvent } = vi.hoisted(() => ({
	user: { id: 32090, username: "ticket-scope", displayName: "Ticket Scope" },
	createLinearIssue: vi.fn(),
	publishEvent: vi.fn(),
}));

const OWN = 3209;
const OTHER = 3210;

vi.mock("../../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../../realtime.js", () => ({
	publishEvent,
	clearPresence: vi.fn(),
}));
vi.mock("../../../auth.js", () => ({
	requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("./rate-limits.js", () => ({
	checkChatLimit: vi.fn(),
	peekChatLimit: vi.fn(),
	peekSubmitLimit: vi.fn().mockResolvedValue({ isLocked: false }),
	recordSubmitSuccess: vi.fn(),
}));
vi.mock("./linear-client.js", () => ({
	createLinearIssue,
	createLinearComment: vi.fn(),
	getLabelId: vi.fn().mockResolvedValue("label"),
	isTicketIntakeConfigured: () => true,
}));

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
	req.user = user as typeof req.user;
	next();
});
app.use("/api", ticketIntakeRouter);
app.use("/api/workspaces/:workspaceId", activityRouter);

async function cleanup() {
	const ids = [[OWN, OTHER]];
	await pool.query("DELETE FROM card_events WHERE workspace_id = ANY($1)", ids);
	await pool.query("DELETE FROM cards WHERE workspace_id = ANY($1)", ids);
	await pool.query(
		"DELETE FROM tracker_vocabularies WHERE workspace_id = ANY($1)",
		ids,
	);
	await pool.query("DELETE FROM workspaces WHERE id = ANY($1)", ids);
	await pool.query("DELETE FROM users WHERE id = $1", [user.id]);
}

async function insertCard(workspaceId: number, title: string) {
	const { rows } = await pool.query<{ id: number }>(
		`INSERT INTO cards (workspace_id, title, position, status_id)
		 SELECT $1, $2, 1024, id FROM tracker_vocabularies
		 WHERE workspace_id = $1 AND kind = 'status' LIMIT 1
		 RETURNING id`,
		[workspaceId, title],
	);
	return rows[0]!.id;
}

const submit = (route: string, cardId?: number) =>
	request(app)
		.post(`/api/workspaces/${OWN}/ticket-intake/${route}`)
		.send({ title: "Broken", description: "Steps", type: "Bug", cardId });

const events = async () =>
	(
		await pool.query<{ card_id: number | null }>(
			"SELECT card_id FROM card_events WHERE workspace_id = $1",
			[OWN],
		)
	).rows;

describe.skipIf(!process.env.RUN_INTEGRATION)("ticket card", () => {
	let ownCard: number;
	let otherCard: number;

	beforeAll(async () => {
		await cleanup();
		await pool.query(
			"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, $3, 'test')",
			[user.id, user.username, user.displayName],
		);
		for (const id of [OWN, OTHER]) {
			await pool.query(
				"INSERT INTO workspaces (id, name, owner_user_id) VALUES ($1, $2, $3)",
				[id, `Workspace ${id}`, user.id],
			);
			await seedTrackerVocabulary(db, id);
		}
		await pool.query(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')",
			[OWN, user.id],
		);
		ownCard = await insertCard(OWN, "Own card");
		otherCard = await insertCard(OTHER, "Card of another workspace");
	});

	beforeEach(async () => {
		createLinearIssue.mockReset().mockResolvedValue({
			issueId: "i",
			issueUrl: "https://linear.app/i",
			issueIdentifier: "I-1",
		});
		publishEvent.mockReset().mockResolvedValue(undefined);
		await pool.query("DELETE FROM card_events WHERE workspace_id = $1", [OWN]);
	});

	afterAll(async () => {
		await cleanup();
		await db.destroy();
	});

	it.each([
		"submit",
		"resubmit",
	])("%s answers 404 for a card of another workspace and sends nothing", async (route) => {
		const res = await submit(route, otherCard);
		if (res.status === 202) {
			await vi.waitFor(() => expect(publishEvent).toHaveBeenCalled());
		}
		const feed = await request(app).get(`/api/workspaces/${OWN}/activity`);
		expect(JSON.stringify(feed.body)).not.toContain(
			"Card of another workspace",
		);
		expect(res.status).toBe(404);
		expect(res.body).toEqual({ error: "Not found" });
		expect(createLinearIssue).not.toHaveBeenCalled();
		expect(await events()).toEqual([]);
	});

	it.each([
		2147483646,
		2 ** 40,
		-1,
	])("answers 404 for the unknown card %s", async (id) => {
		expect((await submit("submit", id)).status).toBe(404);
	});

	it("activity shows titles of its own workspace only", async () => {
		await pool.query(
			`INSERT INTO card_events (workspace_id, card_id, actor_id, event_type, payload)
			 VALUES ($1, $2, $3, 'linear_ticket_created', '{"title":"Broken"}')`,
			[OWN, otherCard, user.id],
		);
		const base = `/api/workspaces/${OWN}/activity`;
		for (const path of [base, `${base}/unified`]) {
			const feed = await request(app).get(path);
			expect(feed.status).toBe(200);
			expect(feed.text).toContain("linear_ticket_created");
			expect(feed.text).not.toContain("Card of another workspace");
		}
		const agent = JSON.stringify(
			await activityDeps.fetchActivityEvents!(OWN, 10),
		);
		expect(agent).toContain("linear_ticket_created");
		expect(agent).not.toContain("Card of another workspace");
	});

	it("still accepts a deleted card of the workspace", async () => {
		const deleted = await insertCard(OWN, "Deleted card");
		await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [
			deleted,
		]);
		expect((await submit("submit", deleted)).status).toBe(202);
		await vi.waitFor(() => expect(publishEvent).toHaveBeenCalled());
	});

	it("records a ticket for a card of the workspace, and one without a card", async () => {
		expect((await submit("submit", ownCard)).status).toBe(202);
		await vi.waitFor(() => expect(publishEvent).toHaveBeenCalledTimes(1));
		expect((await submit("submit")).status).toBe(202);
		await vi.waitFor(() => expect(publishEvent).toHaveBeenCalledTimes(2));
		expect(await events()).toEqual([{ card_id: ownCard }, { card_id: null }]);
	});
});
