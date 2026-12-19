// Integration test for GET /invite-links/:token and POST /invite-links/:token/join.
// Requires PostgreSQL. Run:
//   RUN_INTEGRATION=1 npx vitest run src/modules/workspaces/invite-link-join.integration.test.ts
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

const tag = `ij${Date.now()}`;
const ids: Record<string, number> = {};
// Fixed ids in a range reserved for this file: serial ids would advance the
// shared sequence into ids that other suites insert explicitly (1, 95-99).
const ID_BASE = 359200;
let nextId = ID_BASE;
let wsId = 0;
let wsTwo = 0;

async function mkUser(name: string, ws?: number, role?: string) {
	const u = await pool.query(
		"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1,$2,$2,'h') RETURNING id",
		[nextId++, `${tag}-${name}`],
	);
	ids[name] = u.rows[0].id;
	if (ws && role) {
		await pool.query(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,$3)",
			[ws, ids[name], role],
		);
	}
}
const as = (name: string) => {
	current.id = ids[name];
	current.username = `${tag}-${name}`;
};
const roleOf = async (name: string, ws = wsId) =>
	(
		await pool.query(
			"SELECT role FROM workspace_members WHERE workspace_id=$1 AND user_id=$2",
			[ws, ids[name]],
		)
	).rows[0]?.role;
async function newLink(): Promise<string> {
	as("owner");
	const res = await request(app).post(`/api/workspaces/${wsId}/invite-link`);
	return res.body.link.token;
}
const preview = (t: string) => request(app).get(`/api/invite-links/${t}`);
const join = (t: string) => request(app).post(`/api/invite-links/${t}/join`);
const JUNK = "A".repeat(43);

describe.skipIf(!process.env.RUN_INTEGRATION)("invite link join", () => {
	beforeAll(async () => {
		// Remove leftovers from an aborted run in this file's id range.
		await pool.query("DELETE FROM workspaces WHERE id BETWEEN $1 AND $1 + 99", [
			ID_BASE,
		]);
		await pool.query("DELETE FROM users WHERE id BETWEEN $1 AND $1 + 99", [
			ID_BASE,
		]);
		await mkUser("owner");
		const mk = async (n: string) => {
			const ws = await pool.query(
				"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($3,$1,$2,false) RETURNING id",
				[`${tag} ${n}`, ids.owner, nextId++],
			);
			await pool.query(
				"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,'owner')",
				[ws.rows[0].id, ids.owner],
			);
			return ws.rows[0].id as number;
		};
		wsId = await mk("one");
		wsTwo = await mk("two");
		await mkUser("alice");
		await mkUser("bob");
		await mkUser("carol");
		await mkUser("admin", wsId, "admin");
	});

	afterAll(async () => {
		await pool.query("DELETE FROM workspaces WHERE id = ANY($1)", [
			[wsId, wsTwo],
		]);
		await pool.query("DELETE FROM users WHERE username LIKE $1", [`${tag}-%`]);
	});

	it("previews a valid link without adding the recipient", async () => {
		const token = await newLink();
		as("alice");
		const res = await preview(token);
		expect(res.body).toEqual({
			status: "valid",
			workspace: { id: wsId, name: `${tag} one` },
			alreadyMember: false,
		});
		expect(await roleOf("alice")).toBeUndefined();
	});

	it("reports invalid for junk, wrong-length and unknown tokens", async () => {
		as("alice");
		for (const t of [JUNK, "short", `${"A".repeat(42)}!`]) {
			expect((await preview(t)).body).toEqual({ status: "invalid" });
		}
		expect((await join(JUNK)).status).toBe(404);
	});

	it("joins as member only on POST and lets several users share the link", async () => {
		const token = await newLink();
		as("alice");
		const a = await join(token);
		expect(a.status).toBe(200);
		expect(a.body).toMatchObject({ id: wsId, role: "member" });
		as("bob");
		expect((await join(token)).status).toBe(200);
		expect(await roleOf("alice")).toBe("member");
		expect(await roleOf("bob")).toBe("member");
		await pool.query("DELETE FROM workspace_members WHERE user_id = ANY($1)", [
			[ids.alice, ids.bob],
		]);
	});

	it("reports already a member and keeps a higher role", async () => {
		const token = await newLink();
		as("admin");
		expect((await preview(token)).body.alreadyMember).toBe(true);
		const res = await join(token);
		expect(res.status).toBe(409);
		expect(await roleOf("admin")).toBe("admin");
	});

	it("rejects a join after revoke even when the page was opened earlier", async () => {
		const token = await newLink();
		as("carol");
		expect((await preview(token)).body.status).toBe("valid");
		as("owner");
		await request(app).delete(`/api/workspaces/${wsId}/invite-link`);
		as("carol");
		expect((await join(token)).status).toBe(404);
		expect((await preview(token)).body).toEqual({ status: "invalid" });
		expect(await roleOf("carol")).toBeUndefined();
	});

	it("rejects the old token after regenerate and accepts the new one", async () => {
		const oldToken = await newLink();
		const newToken = await newLink();
		as("carol");
		expect((await join(oldToken)).status).toBe(404);
		expect((await preview(newToken)).body.status).toBe("valid");
		expect(await roleOf("carol")).toBeUndefined();
	});

	it("rejects a join after expiry", async () => {
		const token = await newLink();
		await pool.query(
			"UPDATE workspace_invite_links SET expires_at = now() - interval '1 second' WHERE workspace_id=$1",
			[wsId],
		);
		as("carol");
		expect((await join(token)).status).toBe(404);
		expect((await preview(token)).body.status).toBe("invalid");
	});

	it("accepts a link still valid just before day 7", async () => {
		const token = await newLink();
		await pool.query(
			"UPDATE workspace_invite_links SET expires_at = now() + interval '1 minute' WHERE workspace_id=$1",
			[wsId],
		);
		as("carol");
		expect((await join(token)).status).toBe(200);
		await pool.query("DELETE FROM workspace_members WHERE user_id=$1", [
			ids.carol,
		]);
	});

	it("lets exactly one of two concurrent joins by the same user succeed", async () => {
		const token = await newLink();
		as("alice");
		const [a, b] = await Promise.all([join(token), join(token)]);
		expect([a.status, b.status].sort()).toEqual([200, 409]);
		const n = await pool.query(
			"SELECT count(*)::int AS n FROM workspace_members WHERE workspace_id=$1 AND user_id=$2",
			[wsId, ids.alice],
		);
		expect(n.rows[0].n).toBe(1);
		await pool.query("DELETE FROM workspace_members WHERE user_id=$1", [
			ids.alice,
		]);
	});
});
