// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/connection-route.integration.test.ts
// #269 AC1: owner/admin connect and disconnect one GitHub repo per workspace.
import "dotenv/config";
import express from "express";
import request from "supertest";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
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

import type { AuthUser } from "../../auth.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { createGithubConnectionRouter } from "./index.js";
import {
	cleanupIssueFixture,
	deliver,
	type IssueFixture,
	issueBody,
	setupIssueFixture,
	workspaceCards,
} from "./issue-test-fixture.js";

const WORKSPACE_ID = 7271; // Isolated from every other integration test.
const OWNER_ID = 72711;
const MEMBER_ID = 72712;
const base = `/api/workspaces/${WORKSPACE_ID}/github`;

let fx: IssueFixture;
let currentUser: AuthUser;
const asUser = (id: number): AuthUser => ({
	id,
	username: `gh_sync_${id}`,
	displayName: "Sync User",
	email: null,
	emailVerified: true,
	needsUsername: false,
});

const getToken = vi.fn();
const fetchRepo = vi.fn();
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
	req.user = currentUser;
	next();
});
app.use(
	"/api/workspaces/:workspaceId/github",
	createGithubConnectionRouter({ getToken, fetchRepo }),
);
app.use(createErrorHandler());

async function connectionRows() {
	return db
		.selectFrom("github_repo_connections")
		.selectAll()
		.where("workspace_id", "=", WORKSPACE_ID)
		.execute();
}

async function githubEvents() {
	return db
		.selectFrom("card_events")
		.select(["event_type", "actor_id", "payload"])
		.where("workspace_id", "=", WORKSPACE_ID)
		.where("event_type", "like", "github_%")
		.orderBy("id")
		.execute();
}

const connect = (repo = "acme/app") => request(app).put(base).send({ repo });

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GitHub repo connection API (#269)",
	() => {
		beforeEach(async () => {
			fx = await setupIssueFixture(WORKSPACE_ID, OWNER_ID);
			await pool.query(
				"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, 'Member', 'test') ON CONFLICT (id) DO NOTHING",
				[MEMBER_ID, `gh_sync_${MEMBER_ID}`],
			);
			await pool.query(
				"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')",
				[WORKSPACE_ID, MEMBER_ID],
			);
			currentUser = asUser(OWNER_ID);
			getToken.mockReset().mockResolvedValue({ ok: true, token: "gho_1" });
			fetchRepo.mockReset().mockResolvedValue({
				ok: true,
				repoId: fx.repoId,
				fullName: "Acme/App",
			});
		});
		afterEach(() => cleanupIssueFixture(WORKSPACE_ID));
		afterAll(async () => {
			await cleanupIssueFixture(WORKSPACE_ID);
			await pool.end();
		});

		it("lets the owner connect a readable repo and every member see it", async () => {
			currentUser = asUser(MEMBER_ID);
			expect((await request(app).get(base)).body).toEqual({ connection: null });

			currentUser = asUser(OWNER_ID);
			const res = await connect("acme/app");

			expect(res.status).toBe(200);
			expect(fetchRepo).toHaveBeenCalledWith("gho_1", "acme/app");
			const rows = await connectionRows();
			expect(rows).toHaveLength(1);
			expect(rows[0]).toMatchObject({
				repo_id: String(fx.repoId),
				repo_full_name: "Acme/App",
				connected_by: OWNER_ID,
			});
			expect(await githubEvents()).toEqual([
				{
					event_type: "github_repo_connected",
					actor_id: OWNER_ID,
					payload: { repo: "Acme/App" },
				},
			]);
			currentUser = asUser(MEMBER_ID);
			const seen = await request(app).get(base);
			expect(seen.body.connection).toMatchObject({
				repoFullName: "Acme/App",
				connectedBy: { id: OWNER_ID },
				active: true,
			});
		});

		it("refuses a plain member with 403 and writes nothing", async () => {
			currentUser = asUser(MEMBER_ID);

			expect((await connect()).status).toBe(403);
			expect((await request(app).delete(base)).status).toBe(403);
			expect(await connectionRows()).toHaveLength(0);
			expect(fetchRepo).not.toHaveBeenCalled();
		});

		it("rejects a malformed repo name", async () => {
			expect((await connect("not a repo")).status).toBe(400);
			expect(await connectionRows()).toHaveLength(0);
		});

		it("asks to link GitHub when the admin has no GitHub account", async () => {
			getToken.mockResolvedValue({ ok: false, reason: "not_linked" });

			const res = await connect();

			expect(res.status).toBe(409);
			expect(res.body.code).toBe("github_not_linked");
			expect(await connectionRows()).toHaveLength(0);
		});

		it("asks to sign in with GitHub again when the token is no longer valid", async () => {
			getToken.mockResolvedValue({ ok: false, reason: "reauth" });
			expect((await connect()).body.code).toBe("github_reauth_required");

			getToken.mockResolvedValue({ ok: true, token: "gho_1" });
			fetchRepo.mockResolvedValue({ ok: false, reason: "token_expired" });
			const res = await connect();

			expect(res.status).toBe(409);
			expect(res.body.code).toBe("github_reauth_required");
			expect(await connectionRows()).toHaveLength(0);
		});

		it("refuses a repo the admin's GitHub account cannot read", async () => {
			fetchRepo.mockResolvedValue({ ok: false, reason: "no_access" });

			const res = await connect();

			expect(res.status).toBe(422);
			expect(res.body.code).toBe("github_repo_unreadable");
			expect(res.body.error).toMatch(/install/i);
			expect(await connectionRows()).toHaveLength(0);
		});

		it("refuses a repo the Camel GitHub App is not installed on", async () => {
			fetchRepo.mockResolvedValue({ ok: false, reason: "not_installed" });

			const res = await connect("acme/app");

			expect(res.status).toBe(422);
			expect(res.body.code).toBe("github_app_not_installed");
			expect(res.body.error).toContain("acme/app");
			expect(await connectionRows()).toHaveLength(0);
		});

		it("says GitHub is rate limiting instead of blaming repo access", async () => {
			fetchRepo.mockResolvedValue({ ok: false, reason: "rate_limited" });

			const res = await connect();

			expect(res.status).toBe(503);
			expect(res.body.code).toBe("github_rate_limited");
			expect(await connectionRows()).toHaveLength(0);
		});

		it("explains that a failed token refresh may be temporary", async () => {
			getToken.mockResolvedValue({ ok: false, reason: "reauth" });

			const res = await connect();

			expect(res.body.error).toMatch(/try again/i);
		});

		it("restarts the connection time only when another repo is connected", async () => {
			await connect();
			await pool.query(
				"UPDATE github_repo_connections SET created_at = '2020-01-01' WHERE workspace_id = $1",
				[WORKSPACE_ID],
			);
			await connect();
			expect((await connectionRows())[0]!.created_at.getFullYear()).toBe(2020);

			fetchRepo.mockResolvedValue({
				ok: true,
				repoId: 1,
				fullName: "Acme/Web",
			});
			await connect("acme/web");

			expect(
				(await connectionRows())[0]!.created_at.getFullYear(),
			).toBeGreaterThan(2020);
		});

		it("keeps issue links when the same repo is connected again", async () => {
			await connect();
			await deliver(issueBody(fx, 7));
			const [before] = await connectionRows();

			await connect();
			const [after] = await connectionRows();
			await deliver(issueBody(fx, 7, "closed"));

			expect(after!.id).toBe(before!.id);
			expect((await workspaceCards(WORKSPACE_ID))[0]!.column_id).toBe(
				fx.doneColumnId,
			);
		});

		it("drops the old repo's issue links when another repo is connected", async () => {
			await connect();
			await deliver(issueBody(fx, 7));

			fetchRepo.mockResolvedValue({
				ok: true,
				repoId: fx.repoId + 1,
				fullName: "Acme/Other",
			});
			await connect("acme/other");

			const links = await db
				.selectFrom("github_issue_cards")
				.selectAll()
				.execute();
			const [row] = await connectionRows();
			expect(links.filter((l) => l.connection_id === row!.id)).toHaveLength(0);
			expect(row!.repo_full_name).toBe("Acme/Other");
		});

		it("disconnects, and later webhooks for the repo create or move nothing", async () => {
			await connect();
			await deliver(issueBody(fx, 7));

			const res = await request(app).delete(base);
			await deliver(issueBody(fx, 7, "closed"));
			await deliver(issueBody(fx, 8));

			expect(res.status).toBe(200);
			expect(res.body).toEqual({ connection: null });
			expect(await connectionRows()).toHaveLength(0);
			const cards = await workspaceCards(WORKSPACE_ID);
			expect(cards).toHaveLength(1);
			expect(cards[0]!.column_id).toBe(fx.todoColumnId);
			expect((await githubEvents()).map((e) => e.event_type)).toEqual([
				"github_repo_connected",
				"github_repo_disconnected",
			]);
		});

		it("writes no activity when there is nothing to disconnect", async () => {
			const res = await request(app).delete(base);

			expect(res.status).toBe(200);
			expect(await githubEvents()).toHaveLength(0);
		});

		it("ignores webhooks once the connecting admin has left the workspace", async () => {
			await connect();
			await pool.query(
				"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
				[WORKSPACE_ID, OWNER_ID],
			);

			await deliver(issueBody(fx, 7));

			expect(await workspaceCards(WORKSPACE_ID)).toHaveLength(0);
			currentUser = asUser(MEMBER_ID);
			const seen = await request(app).get(base);
			expect(seen.body.connection).toMatchObject({ active: false });
		});

		it("pauses syncing when the connecting admin is demoted to member", async () => {
			await connect();
			await pool.query(
				"UPDATE workspace_members SET role = 'member' WHERE workspace_id = $1 AND user_id = $2",
				[WORKSPACE_ID, OWNER_ID],
			);

			await deliver(issueBody(fx, 7));

			expect(await workspaceCards(WORKSPACE_ID)).toHaveLength(0);
			const seen = await request(app).get(base);
			expect(seen.body.connection).toMatchObject({ active: false });
		});
	},
);
