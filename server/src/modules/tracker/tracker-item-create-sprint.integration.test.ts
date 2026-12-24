// #409: creating a Task straight into a sprint, as any member (S2.8).
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-item-create-sprint.integration.test.ts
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
import { pool } from "../../db/pool.js";
import {
	createReopeningChecks,
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2630;
const h = createSubtaskHarness(BASE, currentUser);
const { keeps, refs } = createReopeningChecks(h, mockPublishEvent);
const PLAIN = { id: BASE * 10 + 5, username: "creator", displayName: "Cio" };

let sprint: number;
let nextNumber: number;

async function insertSprint(
	project = h.project,
	{ started = false, ended = false } = {},
) {
	nextNumber += 1;
	const [row] = await q(
		`INSERT INTO tracker_sprints
		   (project_id, number, name, start_date, end_date, started_at, ended_at)
		 VALUES ($1, $2, $3, '2026-12-01', '2026-12-14', $4, $5) RETURNING id`,
		[
			project,
			nextNumber,
			`Sprint ${nextNumber}`,
			started ? "2026-12-01T08:00:00Z" : null,
			ended ? "2026-12-14T08:00:00Z" : null,
		],
	);
	return row.id as number;
}
const create = (body: object) =>
	h.post("/work-items", { title: "New", projectId: h.project, ...body });
const setPlanning = (enabled: boolean) =>
	q("UPDATE tracker_projects SET sprints_enabled = $2 WHERE id = $1", [
		h.project,
		enabled,
	]);
const NOT_THIS_PROJECT = {
	fieldErrors: { sprintId: "Choose a sprint from this task's project." },
};

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	nextNumber = 0;
	await setPlanning(true);
	await q(
		`INSERT INTO users (id, username, display_name, password_hash)
		 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[PLAIN.id, PLAIN.username, PLAIN.displayName],
	);
	await q(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
		 VALUES ($1, $2, 'member') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[BASE, PLAIN.id],
	);
	sprint = await insertSprint();
	Object.assign(currentUser, PLAIN);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"a Task created in a sprint",
	() => {
		it.each([
			["planned", false],
			["running", true],
		])("is last in a %s sprint and first in Backlog", async (_name, started) => {
			const target = await insertSprint(h.project, { started });
			const first = await create({ sprintId: target });
			const plain = await create({});
			mockPublishEvent.mockClear();
			const others = () =>
				q(
					`SELECT id, status_id, column_id, position, plan_position,
						sprint_position, version
					 FROM cards WHERE id = ANY($1) ORDER BY id`,
					[[first.body.id, plain.body.id]],
				);
			const before = await others();
			const second = await create({ sprintId: target });
			expect(await others()).toEqual(before);
			expect([first.status, plain.status, second.status]).toEqual([
				201, 201, 201,
			]);
			expect(second.body).toMatchObject({
				sprintId: target,
				columnId: plain.body.columnId,
			});
			expect(second.body.sprintPosition).toBeGreaterThan(
				first.body.sprintPosition,
			);
			expect(plain.body).toMatchObject({
				sprintId: null,
				sprintPosition: null,
			});
			expect(
				mockPublishEvent.mock.calls.map(([, event]) => event.type),
			).toEqual(["card.created"]);
			const [event] = await h.events(second.body.id);
			expect(event).toMatchObject({
				event_type: "create",
				actor_id: PLAIN.id,
				payload: { sprintId: target },
			});
		});

		it("starts without a sprint for null, also while planning is off", async () => {
			expect((await create({ sprintId: null })).body.sprintId).toBeNull();
			await setPlanning(false);
			expect((await create({ sprintId: null })).status).toBe(201);
		});

		it("finds the project through the phase", async () => {
			const [phase] = await q(
				`INSERT INTO tracker_phases (project_id, name, position)
			 VALUES ($1, 'Build', 1000) RETURNING id`,
				[h.project],
			);
			const res = await h.post("/work-items", {
				title: "New",
				phaseId: phase.id,
				sprintId: sprint,
			});
			expect(res.body).toMatchObject({
				sprintId: sprint,
				projectId: h.project,
			});
		});

		it("is refused for anything but a sprint of its project", async () => {
			const other = await insertSprint(await h.insertProject("Other"));
			const foreign = await insertSprint(
				await h.insertProject("Theirs", h.fx.foreignWorkspaceId),
			);
			const gone = await insertSprint();
			await q("UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1", [
				gone,
			]);
			for (const sprintId of [other, foreign, gone, 2147483647]) {
				await keeps(() => create({ sprintId }), 400, NOT_THIS_PROJECT);
			}
			for (const sprintId of ["1", 0, 2147483648]) {
				await keeps(() => create({ sprintId }), 400, {
					fieldErrors: { sprintId: "sprintId must be a sprint id or null" },
				});
			}
			await keeps(
				() => h.post("/work-items", { title: "New", sprintId: sprint }),
				400,
				{
					fieldErrors: {
						sprintId: "Add this task to a project before planning it.",
					},
				},
			);
			await setPlanning(false);
			for (const sprintId of [sprint, foreign]) {
				await keeps(() => create({ sprintId }), 409, { code: "sprints_off" });
			}
		});

		it("is refused in an ended sprint, and a Done Epic stays Done", async () => {
			const ended = await insertSprint(h.project, {
				started: true,
				ended: true,
			});
			await keeps(() => create({ sprintId: ended }), 409, {
				code: "sprint_ended",
			});
			const epic = await h.epic();
			await h.setSlot(epic.id, "done");
			await keeps(
				async () =>
					create({
						sprintId: ended,
						epicId: epic.id,
						reopenAncestors: await refs(epic),
					}),
				409,
				{ code: "sprint_ended" },
			);
		});

		it("is not created when Backlog is full or missing (S2.8)", async () => {
			const { body } = await create({});
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [
				body.columnId,
			]);
			await keeps(() => create({ sprintId: sprint }), 409, {});
			await q("UPDATE columns SET status_role = 'in_progress' WHERE id = $1", [
				body.columnId,
			]);
			await keeps(() => create({ sprintId: sprint }), 409, {});
		});

		it("gets its own place when two are created at once", async () => {
			const both = await Promise.all([
				create({ sprintId: sprint }),
				create({ sprintId: sprint }),
			]);
			expect(both.map((res) => res.status)).toEqual([201, 201]);
			expect(new Set(both.map((res) => res.body.sprintPosition)).size).toBe(2);
		});

		it("is refused when the sprint is deleted while it waits", async () => {
			const res = await during(
				[
					["SELECT 1 FROM workspaces WHERE id = $1 FOR KEY SHARE", [BASE]],
					[
						"UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1",
						[sprint],
					],
				],
				() => create({ sprintId: sprint }),
			);
			expect(res.body).toMatchObject(NOT_THIS_PROJECT);
			expect(res.status).toBe(400);
		});
	},
);
