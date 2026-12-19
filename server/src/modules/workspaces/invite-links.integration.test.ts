// Integration test for /workspaces/:id/invite-link (owner/admin link CRUD).
// Requires PostgreSQL. Run:
//   RUN_INTEGRATION=1 npx vitest run src/modules/workspaces/invite-links.integration.test.ts
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { current } = vi.hoisted(() => ({
	current: { id: 0, username: "x", displayName: "x" },
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn(),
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
			req.user = current;
			next();
		},
	};
});

import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

void db;
const tag = `il${Date.now()}`;
const ids: Record<string, number> = {};
// Fixed ids in a range reserved for this file: serial ids would advance the
// shared sequence into ids that other suites insert explicitly (1, 95-99).
const ID_BASE = 359100;
let nextId = ID_BASE;
let wsId = 0;

async function mkUser(name: string, role?: string) {
	const u = await pool.query(
		"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1,$2,$2,'h') RETURNING id",
		[nextId++, `${tag}-${name}`],
	);
	ids[name] = u.rows[0].id;
	if (role) {
		await pool.query(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,$3)",
			[wsId, ids[name], role],
		);
	}
}
const as = (name: string) => {
	current.id = ids[name];
	current.username = `${tag}-${name}`;
};
const url = () => `/api/workspaces/${wsId}/invite-link`;

describe.skipIf(!process.env.RUN_INTEGRATION)("invite-link routes", () => {
	beforeAll(async () => {
		// Remove leftovers from an aborted run in this file's id range.
		await pool.query("DELETE FROM workspaces WHERE id BETWEEN $1 AND $1 + 99", [
			ID_BASE,
		]);
		await pool.query("DELETE FROM users WHERE id BETWEEN $1 AND $1 + 99", [
			ID_BASE,
		]);
		await mkUser("owner");
		const ws = await pool.query(
			"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($3,$1,$2,false) RETURNING id",
			[`${tag} ws`, ids.owner, nextId++],
		);
		wsId = ws.rows[0].id;
		await pool.query(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,'owner')",
			[wsId, ids.owner],
		);
		await mkUser("admin", "admin");
		await mkUser("member", "member");
		await mkUser("outsider");
	});

	afterAll(async () => {
		await pool.query("DELETE FROM workspaces WHERE id = $1", [wsId]);
		await pool.query("DELETE FROM users WHERE username LIKE $1", [`${tag}-%`]);
	});

	it("members and non-members get an identical 404 on every verb", async () => {
		for (const who of ["member", "outsider"]) {
			as(who);
			for (const verb of ["get", "post", "delete"] as const) {
				const res = await request(app)[verb](url());
				expect(res.status).toBe(404);
				expect(res.body).toEqual({ error: "Not found" });
			}
		}
	});

	it("starts empty, creates a 7 day link, and returns the same token again", async () => {
		as("owner");
		expect((await request(app).get(url())).body).toEqual({ link: null });
		const created = await request(app).post(url());
		expect(created.status).toBe(201);
		const { token, expiresAt } = created.body.link;
		const days = (Date.parse(expiresAt) - Date.now()) / 86_400_000;
		expect(days).toBeGreaterThan(6.99);
		expect(days).toBeLessThanOrEqual(7);
		const got = await request(app).get(url());
		expect(got.body.link.token).toBe(token);
		expect(JSON.stringify(got.body)).not.toContain("token_hash");
	});

	it("lets an admin regenerate, which replaces the previous link", async () => {
		as("owner");
		const first = (await request(app).get(url())).body.link.token;
		as("admin");
		const second = (await request(app).post(url())).body.link.token;
		expect(second).not.toBe(first);
		const rows = await pool.query(
			"SELECT count(*)::int AS n FROM workspace_invite_links WHERE workspace_id=$1",
			[wsId],
		);
		expect(rows.rows[0].n).toBe(1);
		expect((await request(app).get(url())).body.link.token).toBe(second);
	});

	it("treats an expired row, and a row whose hash no longer matches, as no link", async () => {
		as("owner");
		await request(app).post(url());
		await pool.query(
			"UPDATE workspace_invite_links SET expires_at = now() - interval '1 second' WHERE workspace_id=$1",
			[wsId],
		);
		expect((await request(app).get(url())).body).toEqual({ link: null });
		await request(app).post(url());
		await pool.query(
			"UPDATE workspace_invite_links SET token_hash='stale' WHERE workspace_id=$1",
			[wsId],
		);
		expect((await request(app).get(url())).body).toEqual({ link: null });
	});

	it("revokes: delete removes the row, then GET is empty and a second delete is 404", async () => {
		as("owner");
		await request(app).post(url());
		expect((await request(app).delete(url())).status).toBe(204);
		expect((await request(app).get(url())).body).toEqual({ link: null });
		expect((await request(app).delete(url())).status).toBe(404);
	});

	it("create-if-missing from two callers yields one link that both share", async () => {
		as("owner");
		await request(app).delete(url());
		const [a, b] = await Promise.all([
			request(app).post(url()).send({ ifMissing: true }),
			request(app).post(url()).send({ ifMissing: true }),
		]);
		expect(a.body.link.token).toBe(b.body.link.token);
		expect((await request(app).get(url())).body.link.token).toBe(
			a.body.link.token,
		);
	});

	it("create-if-missing keeps an active link instead of replacing it", async () => {
		as("owner");
		const first = (await request(app).post(url())).body.link.token;
		const again = await request(app).post(url()).send({ ifMissing: true });
		expect(again.status).toBe(200);
		expect(again.body).toMatchObject({ created: false });
		expect(again.body.link.token).toBe(first);
	});

	it("create-if-missing replaces an expired link", async () => {
		as("owner");
		const old = (await request(app).post(url())).body.link.token;
		await pool.query(
			"UPDATE workspace_invite_links SET expires_at = now() - interval '1 second' WHERE workspace_id=$1",
			[wsId],
		);
		const res = await request(app).post(url()).send({ ifMissing: true });
		expect(res.status).toBe(201);
		expect(res.body.created).toBe(true);
		expect(res.body.link.token).not.toBe(old);
	});

	it("create-if-missing replaces a link the current secret no longer derives", async () => {
		as("owner");
		await request(app).post(url());
		await pool.query(
			"UPDATE workspace_invite_links SET token_hash='stale' WHERE workspace_id=$1",
			[wsId],
		);
		const res = await request(app).post(url()).send({ ifMissing: true });
		expect(res.status).toBe(201);
		expect((await request(app).get(url())).body.link.token).toBe(
			res.body.link.token,
		);
	});

	it("regenerates with no body and rejects a non-boolean ifMissing", async () => {
		as("owner");
		const res = await request(app).post(url());
		expect(res.status).toBe(201);
		expect(res.body.created).toBe(true);
		const bad = await request(app).post(url()).send({ ifMissing: "yes" });
		expect(bad.status).toBe(400);
		expect(bad.body.error).toEqual(expect.any(String));
	});

	it("rejects a non-integer workspace id with the standard 400", async () => {
		as("owner");
		const res = await request(app).get("/api/workspaces/abc/invite-link");
		expect(res.status).toBe(400);
	});
});
