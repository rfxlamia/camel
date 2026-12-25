// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/card-write-races.integration.test.ts
// #532: card writes must not deadlock with changes that lock the workspace first.
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, retryDelay } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	retryDelay: vi.fn(),
}));

vi.mock("../../lib/busy-retry-delay.js", () => ({
	busyRetryDelay: retryDelay,
}));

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

import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { raceAt } from "../../lib/lock-race.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2980; // Unused by the other collab-fixture suites.
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

const q = async (text: string, params: unknown[] = []) =>
	(await pool.query(text, params)).rows;

let fx: CollabFixture;
let project: number;
let card: number;
let nextKey = 9000;

const at = (rest: string) => `/api/workspaces/${fx.workspaceId}${rest}`;
const status = (pending: PromiseLike<request.Response>) =>
	pending.then((res) => res.status);

/** A Task of the project; on the Board only with `placed`. */
async function task({ placed }: { placed: boolean }) {
	nextKey += 1;
	const id = await insertCard(fx.workspaceId, placed ? fx.columnId : null);
	await q(
		`UPDATE cards SET project_id = $2, key_number = $3::int, plan_position = $3::int
		 WHERE id = $1`,
		[id, project, nextKey],
	);
	return { id, key: `CW-${nextKey}` };
}

const version = async () =>
	(await q("SELECT version FROM cards WHERE id = $1", [card]))[0].version;

async function checklistItem() {
	const [row] = await q(
		`INSERT INTO card_checklist_items (workspace_id, card_id, title, position)
		 VALUES ($1, $2, 'Step', 1) RETURNING id`,
		[fx.workspaceId, card],
	);
	return `/cards/${card}/checklist/${row.id}`;
}

/** Marks a Task done as `userId`, who is assigned to it. */
async function markDone(userId: number) {
	const { id, key } = await task({ placed: false });
	await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
		id,
		userId,
	]);
	return () =>
		status(
			request(app)
				.post(`/api/my-work/${fx.workspaceId}/tracker/${key}/done`)
				.send({}),
		);
}

const removeProject = () =>
	status(
		request(app)
			.delete(at(`/tracker/projects/${project}`))
			.send({}),
	);

describe.runIf(process.env.RUN_INTEGRATION)("card writes (#532)", () => {
	beforeEach(async () => {
		fx = await setupCollabFixture(BASE);
		await q("DELETE FROM tracker_projects WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		Object.assign(currentUser, fx.member);
		const [row] = await q(
			`INSERT INTO tracker_projects (workspace_id, name, position)
			 VALUES ($1, 'Launch', 1000) RETURNING id`,
			[fx.workspaceId],
		);
		project = row.id;
		card = (await task({ placed: true })).id;
		retryDelay
			.mockReset()
			.mockImplementation(
				() => new Promise((resolve) => setTimeout(resolve, 50)),
			);
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	type Write = () => PromiseLike<number>;
	const writes: Record<
		string,
		{
			ok: number;
			barrier?: Parameters<typeof raceAt>[0];
			prepare: () => Promise<Write>;
		}
	> = {
		"delete a card": {
			ok: 204,
			prepare: async () => () =>
				status(request(app).delete(at(`/cards/${card}`))),
		},
		"add a checklist item": {
			ok: 201,
			barrier: "card_checklist_items",
			prepare: async () => {
				const body = { title: "Step", version: await version() };
				return () =>
					status(
						request(app)
							.post(at(`/cards/${card}/checklist`))
							.send(body),
					);
			},
		},
		"rename a checklist item": {
			ok: 200,
			prepare: async () => {
				const url = at(await checklistItem());
				const body = { title: "Other", version: await version() };
				return () => status(request(app).patch(url).send(body));
			},
		},
		"delete a checklist item": {
			ok: 200,
			prepare: async () => {
				const url = at(await checklistItem());
				const body = { version: await version() };
				return () => status(request(app).delete(url).send(body));
			},
		},
		"delete an attachment": {
			ok: 204,
			prepare: async () => {
				const [row] = await q(
					`INSERT INTO attachments
					   (card_id, mime_type, thumbnail_path, original_path,
					    thumbnail_size_bytes, original_size_bytes)
					 VALUES ($1, 'image/png', 'test/t.png', 'test/o.png', 10, 20)
					 RETURNING id`,
					[card],
				);
				return () =>
					status(
						request(app).delete(at(`/cards/${card}/attachments/${row.id}`)),
					);
			},
		},
		"add a comment": {
			ok: 201,
			barrier: "card_comments",
			prepare: async () => () =>
				status(
					request(app)
						.post(at(`/cards/${card}/comments`))
						.send({ body: "Hello" }),
				),
		},
		"delete an unplaced Task": {
			ok: 204,
			prepare: async () => {
				const { key } = await task({ placed: false });
				return () => status(request(app).delete(at(`/tracker/items/${key}`)));
			},
		},
		"reorder a Task": {
			ok: 200,
			prepare: async () => {
				const { key: beforeKey } = await task({ placed: false });
				const { key } = await task({ placed: false });
				const url = at(`/tracker/items/${key}/position`);
				return () =>
					status(request(app).patch(url).send({ afterKey: beforeKey }));
			},
		},
		"mark a Task done in My Work": {
			ok: 200,
			prepare: () => markDone(fx.member.id),
		},
	};

	it.each(
		Object.entries(writes),
	)("%s while its project is deleted", async (_name, {
		ok,
		barrier = "card_events",
		prepare,
	}) => {
		const write = await prepare();
		expect(await raceAt(barrier, write, removeProject)).toEqual([ok, 204]);
		// A deadlock that hits a retried write would not show in its status.
		expect(retryDelay).not.toHaveBeenCalled();
	});

	it("mark a Task done while that member is removed", async () => {
		const { outsider: leaving } = fx;
		await q(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
			 VALUES ($1, $2, 'member')`,
			[fx.workspaceId, leaving.id],
		);
		const write = await markDone(leaving.id);
		Object.assign(currentUser, leaving);
		const statuses = await raceAt("card_events", write, () => {
			Object.assign(currentUser, fx.member);
			return status(request(app).delete(at(`/members/${leaving.id}`)));
		});
		// 404 when the member is gone before the route reads the Task again.
		expect(statuses).toEqual([expect.toBeOneOf([200, 404]), 204]);
		expect(retryDelay).not.toHaveBeenCalled();
		const [saved] = await q(
			`SELECT v.slot FROM cards AS c
			 JOIN tracker_vocabularies AS v ON v.id = c.status_id
			 WHERE c.workspace_id = $1 AND c.key_number = $2`,
			[fx.workspaceId, nextKey],
		);
		expect(saved.slot).toBe("done");
	});
});
