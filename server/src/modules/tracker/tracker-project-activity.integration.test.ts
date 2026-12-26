// server/src/modules/tracker/tracker-project-activity.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-activity.integration.test.ts
// Stored card_events for one live project (#563). The read does not compute
// health, rollup, burndown, trend, or a baseline.
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn(),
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

import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const WORKSPACE_ID = 75630; // Isolated from every other integration test.
const OTHER_WORKSPACE_ID = 75639;
const OWNER = { id: 75631, username: "ov-owner", displayName: "Ov Owner" };
const MEMBER = { id: 75632, username: "ov-member", displayName: "Ov Member" };
const USERS = [OWNER, MEMBER];
const ACTIVITY = `/api/workspaces/${WORKSPACE_ID}/tracker/projects`;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
	return (await pool.query(text, params)).rows as T[];
}

function actAs(user: typeof MEMBER) {
	Object.assign(currentUser, user);
}

async function cleanup() {
	const ids = [WORKSPACE_ID, OTHER_WORKSPACE_ID];
	await q("DELETE FROM card_events WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM cards WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM tracker_vocabularies WHERE workspace_id = ANY($1)", [
		ids,
	]);
	await q("DELETE FROM workspaces WHERE id = ANY($1)", [ids]);
	await q("DELETE FROM users WHERE id = ANY($1)", [
		USERS.map((user) => user.id),
	]);
}

const insertProject = async (
	name: string,
	workspaceId = WORKSPACE_ID,
	deleted = false,
) =>
	(
		await q<{ id: number }>(
			`INSERT INTO tracker_projects (workspace_id, name, position, deleted_at)
			 VALUES ($1, $2, 1024, CASE WHEN $3 THEN now() ELSE NULL END)
			 RETURNING id`,
			[workspaceId, name, deleted],
		)
	)[0]!.id;

const insertTask = async (title: string, projectId: number) =>
	(
		await q<{ id: number }>(
			`INSERT INTO cards
				(workspace_id, title, position, project_id, status_id, item_type)
			 VALUES ($1, $2, 1024, $3,
				(SELECT id FROM tracker_vocabularies
				 WHERE workspace_id = $1 AND kind = 'status' ORDER BY position LIMIT 1),
				'task')
			 RETURNING id`,
			[WORKSPACE_ID, title, projectId],
		)
	)[0]!.id;

const insertSubtask = async (title: string, parentId: number) =>
	(
		await q<{ id: number }>(
			`INSERT INTO cards
				(workspace_id, title, position, item_type, parent_id, status_id)
			 VALUES ($1, $2, 1024, 'subtask', $3,
				(SELECT id FROM tracker_vocabularies
				 WHERE workspace_id = $1 AND kind = 'status' ORDER BY position LIMIT 1))
			 RETURNING id`,
			[WORKSPACE_ID, title, parentId],
		)
	)[0]!.id;

const insertEvent = async (opts: {
	cardId?: number | null;
	type: string;
	payload: Record<string, unknown>;
	at: string;
}) =>
	(
		await q<{ id: number }>(
			`INSERT INTO card_events
				(workspace_id, card_id, actor_id, event_type, payload, created_at)
			 VALUES ($1, $2, $3, $4, $5::jsonb, $6)
			 RETURNING id`,
			[
				WORKSPACE_ID,
				opts.cardId ?? null,
				MEMBER.id,
				opts.type,
				JSON.stringify(opts.payload),
				opts.at,
			],
		)
	)[0]!.id;

type Seed = {
	projectA: number;
	emptyId: number;
	deletedId: number;
	otherId: number;
	included: number[];
	taskEventId: number;
	taskId: number;
	absent: number[];
};

let seed: Seed;

async function setup(): Promise<void> {
	await cleanup();
	for (const user of USERS) {
		await q(
			`INSERT INTO users (id, username, display_name, password_hash)
			 VALUES ($1, $2, $3, 'hashed')`,
			[user.id, user.username, user.displayName],
		);
	}
	for (const id of [WORKSPACE_ID, OTHER_WORKSPACE_ID]) {
		await q(
			`INSERT INTO workspaces (id, name, owner_user_id, is_personal)
			 VALUES ($1, 'Overview', $2, false)`,
			[id, OWNER.id],
		);
	}
	await q(
		"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner'), ($1, $3, 'member')",
		[WORKSPACE_ID, OWNER.id, MEMBER.id],
	);
	await seedTrackerVocabulary(db, WORKSPACE_ID);

	const projectA = await insertProject("Alpha");
	const projectB = await insertProject("Beta");
	const emptyId = await insertProject("Quiet");
	const deletedId = await insertProject("Gone project", WORKSPACE_ID, true);
	const otherId = await insertProject("Elsewhere", OTHER_WORKSPACE_ID);

	const taskId = await insertTask("Ship", projectA);
	const subtaskId = await insertSubtask("Check", taskId);
	const deletedCardId = await insertTask("Retired", projectA);
	await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [deletedCardId]);
	const parentId = await insertTask("Parent", projectA);
	const buriedId = await insertSubtask("Buried", parentId);
	await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [buriedId]);
	await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [parentId]);

	const otherTaskId = await insertTask("Other", projectB);
	const otherParentId = await insertTask("Other parent", projectB);
	const otherSubtaskId = await insertSubtask("Other child", otherParentId);

	const payloadId = await insertEvent({
		type: "tracker_project_updated",
		payload: { projectId: projectA },
		at: "2026-06-05T00:00:00Z",
	});
	const subtaskEventId = await insertEvent({
		cardId: subtaskId,
		type: "tracker_item_updated",
		payload: {},
		at: "2026-06-04T00:00:00Z",
	});
	const taskEventId = await insertEvent({
		cardId: taskId,
		type: "tracker_item_updated",
		payload: {},
		at: "2026-06-03T00:00:00Z",
	});
	const deletedCardEventId = await insertEvent({
		cardId: deletedCardId,
		type: "tracker_item_updated",
		payload: { cardTitle: "Retired" },
		at: "2026-06-02T00:00:00Z",
	});
	const buriedEventId = await insertEvent({
		cardId: buriedId,
		type: "tracker_item_updated",
		payload: {},
		at: "2026-06-01T00:00:00Z",
	});
	await q(
		`INSERT INTO card_events
			(workspace_id, actor_id, event_type, payload, created_at)
		 SELECT $1, $2, 'tracker_project_updated',
			jsonb_build_object('projectId', $3::int),
			timestamptz '2026-05-01' - (n || ' minutes')::interval
		 FROM generate_series(0, 44) AS n`,
		[WORKSPACE_ID, MEMBER.id, projectA],
	);
	const oldestId = await insertEvent({
		type: "tracker_project_updated",
		payload: { projectId: projectA, marker: "oldest" },
		at: "2020-01-01T00:00:00Z",
	});
	const newerExcluded = [
		await insertEvent({
			cardId: otherTaskId,
			type: "tracker_item_updated",
			payload: {},
			at: "2026-07-01T00:00:00Z",
		}),
		await insertEvent({
			type: "tracker_project_updated",
			payload: { projectId: projectB },
			at: "2026-07-02T00:00:00Z",
		}),
		await insertEvent({
			cardId: otherSubtaskId,
			type: "tracker_item_updated",
			payload: {},
			at: "2026-07-03T00:00:00Z",
		}),
		await insertEvent({
			type: "tracker_project_updated",
			payload: { projectId: "soon" },
			at: "2026-07-04T00:00:00Z",
		}),
	];

	seed = {
		projectA,
		emptyId,
		deletedId,
		otherId,
		included: [
			payloadId,
			subtaskEventId,
			taskEventId,
			deletedCardEventId,
			buriedEventId,
		],
		taskEventId,
		taskId,
		absent: [oldestId, ...newerExcluded],
	};
	actAs(MEMBER);
}

const read = (projectId: number | string) =>
	request(app).get(`${ACTIVITY}/${projectId}/activity`);

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GET /tracker/projects/:projectId/activity",
	() => {
		beforeEach(setup);
		afterAll(async () => {
			await cleanup();
			await pool.end();
		});

		it("returns the project's stored events, newest first, and nothing else", async () => {
			const before = await q<{ n: number }>(
				"SELECT count(*)::int AS n FROM card_events WHERE workspace_id = $1",
				[WORKSPACE_ID],
			);
			const res = await read(seed.projectA);
			expect(res.status).toBe(200);
			expect(Object.keys(res.body)).toEqual(["events"]);
			const ids = res.body.events.map((event: { id: number }) => event.id);
			expect(ids.slice(0, 5)).toEqual(seed.included);
			expect(ids).toHaveLength(50);
			for (const id of seed.absent) expect(ids).not.toContain(id);
			expect(
				res.body.events.find(
					(event: { id: number }) => event.id === seed.taskEventId,
				),
			).toEqual({
				id: seed.taskEventId,
				type: "tracker_item_updated",
				cardId: seed.taskId,
				cardTitle: "Ship",
				fromColumn: null,
				toColumn: null,
				actor: { username: MEMBER.username, displayName: MEMBER.displayName },
				createdAt: "2026-06-03T00:00:00.000Z",
			});
			const deleted = res.body.events.find(
				(event: { id: number }) => event.id === seed.included[3],
			);
			expect(deleted.cardTitle).toBeNull();
			expect(
				await q(
					"SELECT count(*)::int AS n FROM card_events WHERE workspace_id = $1",
					[WORKSPACE_ID],
				),
			).toEqual(before);
		});

		it("returns an empty list for a live project with no events", async () => {
			const res = await read(seed.emptyId);
			expect(res.status).toBe(200);
			expect(res.body).toEqual({ events: [] });
		});

		it("answers 404 when the project is unknown, deleted, or in another workspace", async () => {
			for (const id of [2147483646, seed.deletedId, seed.otherId]) {
				const res = await read(id);
				expect(res.status).toBe(404);
				expect(res.body).toEqual({ error: "Not found" });
			}
		});

		it("rejects a project id that is not an integer", async () => {
			const res = await read("abc");
			expect(res.status).toBe(400);
			expect(res.body).toEqual({ error: "invalid project id" });
		});
	},
);
