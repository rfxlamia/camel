// #478: what a confirmed move keeps, who may make one, what is refused, and that
// a failure or refusal changes nothing.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-move-safety.integration.test.ts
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
import { confirmMove } from "../../lib/project-move.test-support.js";
import {
	createProjectMoveHarness,
	KINDS,
	type Kind,
} from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2790; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const { details, keeps, link, patch, phase, set, stored } = m;
/** Neither Owner, Admin nor a manager of a project. */
const PLAIN = { id: BASE * 10 + 5, username: "mover", displayName: "Pia" };

let other: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	other = await h.insertProject("Release");
	await q(
		`INSERT INTO users (id, username, display_name, password_hash)
		 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[PLAIN.id, PLAIN.username, PLAIN.displayName],
	);
	await q(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
		 VALUES ($1, $2, 'member') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[h.fx.workspaceId, PLAIN.id],
	);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

/** Fills every kind of detail an item can have. */
async function fill({ id }: Item) {
	const [ws, me] = [h.fx.workspaceId, h.fx.member.id];
	const label = (
		await q(
			`SELECT id FROM tracker_vocabularies
			 WHERE workspace_id = $1 AND kind = 'label' ORDER BY id LIMIT 1`,
			[ws],
		)
	)[0]?.id as number;
	await q(
		`UPDATE cards SET description = 'Why', start_date = '2026-01-02',
			due_date = '2026-02-03', time_source = 'assignees', priority_id = (
				SELECT id FROM tracker_vocabularies
				WHERE workspace_id = $2 AND kind = 'priority' ORDER BY id LIMIT 1)
		 WHERE id = $1`,
		[id, ws],
	);
	for (const [sql, params] of [
		[
			"INSERT INTO card_labels (card_id, vocabulary_id) VALUES ($1, $2)",
			[id, label],
		],
		["INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [id, me]],
		[
			"INSERT INTO card_time_estimates (card_id, user_id, minutes) VALUES ($1, $2, 90)",
			[id, me],
		],
		[
			"INSERT INTO card_comments (card_id, workspace_id, author_id, body) VALUES ($1, $2, $3, 'Hi')",
			[id, ws, me],
		],
		[
			"INSERT INTO card_checklist_items (card_id, workspace_id, title, position) VALUES ($1, $2, 'Step', 1)",
			[id, ws],
		],
		[
			`INSERT INTO attachments (card_id, mime_type, thumbnail_path,
				original_path, thumbnail_size_bytes, original_size_bytes)
			 VALUES ($1, 'image/png', 't', 'o', 1, 1)`,
			[id],
		],
	] as [string, unknown[]][])
		await q(sql, params);
	return label;
}

/** A Task with a Subtask, an Epic, a link and a running sprint. */
async function group(kind: Kind) {
	const task = await m.task(kind);
	const sub = await h.subtask(task.key, "Palette");
	const partner = await h.task("Partner");
	const epic = await h.epic();
	await set(task.id, "epic_id", epic.id);
	await m.link(partner, task);
	await m.putInSprint(task.id, await m.sprint("Sprint 1", "running"));
	return { task, sub, partner, epic };
}
const tokenOf = async (kind: Kind, task: Item, body: object) =>
	(await patch(kind, task, body)).body.move.token as string;

describe.skipIf(!process.env.RUN_INTEGRATION).each(KINDS)(
	"a confirmed move of a %s task",
	(kind) => {
		const move = (task: Item, body: object = { projectId: other }) =>
			confirmMove((sent) => patch(kind, task, sent), body);

		it("keeps every detail and the earlier activity of the Task and its Subtask", async () => {
			const { task, sub } = await group(kind);
			await fill(task);
			await fill(sub);
			await h.patch(`/cards/${sub.id}`, { title: "Palette 2" });
			const before = await m.details();
			for (const rows of Object.values(before))
				expect(rows.length).toBeGreaterThanOrEqual(2);
			const rows = [await stored(task.id), await stored(sub.id)];

			expect((await move(task)).status).toBe(200);
			const { activity, ...rest } = await m.details();
			const { activity: earlier, ...kept } = before;
			expect(rest).toEqual(kept);
			expect(activity.slice(0, earlier.length)).toEqual(earlier);
			expect(await stored(sub.id)).toEqual(rows[1]);
			expect(await stored(task.id)).toEqual({
				...rows[0],
				project_id: other,
				epic_id: null,
				sprint_id: null,
				sprint_position: null,
				version: rows[0].version + 1,
				updated_at: expect.anything(),
				plan_position: kind === "board" ? rows[0].plan_position : 1024,
			});
		});

		it("does not change the history of an ended sprint", async () => {
			const { task, sub } = await group(kind);
			const { sprint_id: sprint } = await stored(task.id);
			await q(
				"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
				[h.project],
			);
			for (const { id } of [sub, task]) await h.setSlot(id, "done");
			const [{ version }] = await q(
				"SELECT version FROM tracker_sprints WHERE id = $1",
				[sprint],
			);
			const ended = await h.post(`/tracker/sprints/${sprint}/end`, {
				version,
				moveTo: null,
			});
			expect(ended.status).toBe(200);
			const history = async () =>
				(await h.get(`/tracker/sprints/${sprint}/history`)).body;
			const before = await history();
			expect(before.tasks).toEqual([
				expect.objectContaining({ id: task.id, outcome: "completed" }),
			]);
			expect((await move(task)).status).toBe(200);
			expect(await history()).toEqual(before);
		});

		it("is open to a plain member, and to nobody outside the workspace", async () => {
			const { task } = await group(kind);
			const confirmed = {
				projectId: other,
				confirmMove: await tokenOf(kind, task, { projectId: other }),
			};
			Object.assign(currentUser, h.fx.outsider);
			for (const body of [{ projectId: other }, confirmed])
				await keeps(() => patch(kind, task, body), 404, {});
			Object.assign(currentUser, PLAIN);
			expect((await patch(kind, task, confirmed)).status).toBe(200);
		});

		it("never reaches another workspace's or a deleted project", async () => {
			const { task } = await group(kind);
			const foreign = await h.insertProject("Theirs", h.fx.foreignWorkspaceId);
			const theirs = await phase("Theirs", foreign);
			const confirmMove = await tokenOf(kind, task, { projectId: other });
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				other,
			]);
			for (const body of [
				{ projectId: foreign },
				{ projectId: foreign, phaseId: theirs },
				{ phaseId: theirs },
				{ projectId: other },
				{ projectId: 2147483647 },
			])
				for (const sent of [body, { ...body, confirmMove }])
					await keeps(() => patch(kind, task, sent), 400, {
						error: expect.any(String),
					});
		});

		it("tells other clients once that both projects changed", async () => {
			const { task } = await group(kind);
			const types = async (send: () => Promise<unknown>) => {
				mockPublishEvent.mockClear();
				await send();
				return mockPublishEvent.mock.calls.map(([, event]) => event.type);
			};
			const own = kind === "board" ? "card.updated" : "tracker.updated";
			expect(await types(() => move(task))).toEqual([
				own,
				"tracker.project.updated",
			]);
			const same = { projectId: other, title: "Renamed" };
			expect(await types(() => patch(kind, task, same))).toEqual([own]);
			await set(task.id, "project_id", null);
			expect(
				await types(() => patch(kind, task, { projectId: other })),
			).toEqual([own]);
		});

		it.each([
			["the record of a removed link", "tracker_dependency_removed"],
			[
				"the record of the move, after every write",
				kind === "board" ? "update" : "tracker_item_updated",
			],
		])("changes nothing when %s fails", async (_name, eventType) => {
			const { task, sub } = await group(kind);
			const label = await fill(task);
			await fill(sub);
			await q("DELETE FROM card_labels WHERE card_id = $1", [task.id]);
			const body = {
				projectId: other,
				title: "Renamed",
				assigneeIds: [PLAIN.id],
				labelIds: [label],
			};
			const confirmMove = await tokenOf(kind, task, body);
			await q(`CREATE FUNCTION fail_2790() RETURNS trigger LANGUAGE plpgsql AS
			$f$ BEGIN RAISE EXCEPTION 'forced'; END $f$`);
			await q(`CREATE TRIGGER fail_2790 BEFORE INSERT ON card_events
			FOR EACH ROW WHEN (NEW.workspace_id = ${h.fx.workspaceId}
				AND NEW.event_type = '${eventType}') EXECUTE FUNCTION fail_2790()`);
			try {
				await keeps(() => patch(kind, task, { ...body, confirmMove }), 500, {});
			} finally {
				await q("DROP FUNCTION fail_2790 CASCADE");
			}
			expect((await patch(kind, task, { ...body, confirmMove })).status).toBe(
				200,
			);
		});
	},
);

describe.skipIf(!process.env.RUN_INTEGRATION)("a link", () => {
	it("is recorded as removed once when a move takes it first", async () => {
		const [first, next] = [await h.task("Copy"), await h.task("Launch page")];
		await link(first, next);
		const path = `/tracker/projects/${h.project}/dependencies/${first.id}/${next.id}`;
		const before = await details();
		// The move has deleted the link and is about to commit.
		const res = await during(
			[["DELETE FROM tracker_dependencies WHERE successor_id = $1", [next.id]]],
			async () => request(h.app).delete(h.at(path)),
		);
		expect(res.status).toBe(404);
		expect(await details()).toEqual(before);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("what never moves alone", () => {
	it("a Subtask", async () => {
		const { task, sub } = await group("board");
		const confirmMove = await tokenOf("board", task, { projectId: other });
		for (const body of [{ projectId: other }, { projectId: null }])
			for (const sent of [body, { ...body, confirmMove }])
				await keeps(() => h.patch(`/cards/${sub.id}`, sent), 400, {
					error: "A Subtask follows its Task's project, phase and Epic.",
				});
	});

	it("an Epic", async () => {
		const { epic } = await group("board");
		const body = { projectId: other, version: epic.version };
		await keeps(() => h.patch(`/cards/${epic.id}`, body), 404, {});
		await keeps(() => h.patch(`/work-items/${epic.key}`, body), 404, {});
		// Its own route asks first (tracker-epic-move suite).
		await keeps(() => h.patch(`/tracker/epics/${epic.id}`, body), 409, {
			code: "project_move",
		});
	});
});
