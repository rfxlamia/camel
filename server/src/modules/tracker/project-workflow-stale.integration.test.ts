// #472 (AC12, AC15): a page opened before a customization cannot move a card to
// a workspace column, and migrating again keeps columns and cards.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/project-workflow-stale.integration.test.ts
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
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

import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3350; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

let doing: number;
let workspace: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	workspace = h.fx.workspaceId;
	await q("DELETE FROM cards WHERE workspace_id = $1", [workspace]);
	await q("UPDATE columns SET status_role = 'backlog' WHERE id = $1", [
		h.fx.columnId,
	]);
	doing = await h.insertColumn("Doing", { position: 2000 });
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

const customize = async () => {
	const res = await request(h.app).post(
		h.at(`/tracker/projects/${h.project}/workflow`),
	);
	expect(res.status).toBe(201);
};

run("a page opened before the customization (AC12)", () => {
	let item: Item;

	beforeEach(async () => {
		item = await h.task("Stale");
		await customize();
		mockPublishEvent.mockClear();
	});

	async function refused(
		send: () => PromiseLike<request.Response>,
		code: string,
	) {
		const before = await h.snapshot();
		const res = await send();
		expect(res.body.code).toBe(code);
		expect(res.status).toBe(409);
		expect(await h.snapshot()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	}

	const move = (toColumnId: number) => () =>
		h.post(`/cards/${item.id}/move`, { toColumnId, index: 0 });

	it("cannot move the card to another workspace column", async () => {
		await refused(move(doing), "column_outside_workflow");
	});

	it("cannot reorder the card in its old workspace column", async () => {
		await refused(move(h.fx.columnId), "column_outside_workflow");
	});

	it("cannot set a status together with a workspace column", async () => {
		const statusId = await h.statusId("in_progress");
		const { version } = await h.stored(item.id);
		await refused(
			() =>
				h.patch(`/work-items/${item.key}`, {
					statusId,
					columnId: doing,
					version,
				}),
			"column_status_mismatch",
		);
	});
});

const stored = async () => ({
	columns: await q(
		"SELECT * FROM columns WHERE workspace_id = $1 ORDER BY id",
		[workspace],
	),
	cards: await q("SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id", [
		workspace,
	]),
});

run("migrating a database with both kinds of project (AC15)", () => {
	it("leaves columns and cards unchanged, run twice", async () => {
		// No Done column, so the copy has a gap; a retired column too.
		const retired = await h.insertColumn("Old", { position: 9000 });
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [retired]);
		const inheriting = await h.insertProject("Support");
		await h.task("Own");
		const gone = await h.task("Gone");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
		await h.task("Shared", { projectId: inheriting });
		await customize();
		const before = await stored();
		expect(before.columns.filter((c) => c.project_id !== null)).toHaveLength(2);
		expect(before.cards).toHaveLength(3);

		const client = await pool.connect();
		try {
			await applySchema(client);
			await applySchema(client);
		} finally {
			client.release();
		}

		expect(await stored()).toEqual(before);
	}, 60_000);
});
