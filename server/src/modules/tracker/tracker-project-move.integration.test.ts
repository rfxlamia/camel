// #478: a Task leaves its project only after a confirmed preview, together with
// its Subtasks and without the links the target project cannot have.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-move.integration.test.ts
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
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2780; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);

let other: number;

const link = (predecessor: Item, successor: Item, project = h.project) =>
	q(
		`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
		 VALUES ($1, $2, $3)`,
		[predecessor.id, successor.id, project],
	);
const links = async () =>
	(
		await q(
			`SELECT d.predecessor_id, d.successor_id FROM tracker_dependencies AS d
			 JOIN cards AS c ON c.id = d.predecessor_id
			 WHERE c.workspace_id = $1 ORDER BY 1, 2`,
			[h.fx.workspaceId],
		)
	).map((row) => [row.predecessor_id, row.successor_id]);
const phase = async (name: string, project = h.project) =>
	(
		await q(
			`INSERT INTO tracker_phases (project_id, name, position)
			 VALUES ($1, $2, 1000) RETURNING id`,
			[project, name],
		)
	)[0].id as number;
const sprint = async (name: string, state: "planned" | "running" = "planned") =>
	(
		await q(
			`INSERT INTO tracker_sprints
				(project_id, number, name, start_date, end_date, started_at)
			 SELECT $1, count(*) + 1, $2, '2026-01-01', '2099-01-01', $3
			 FROM tracker_sprints WHERE project_id = $1 RETURNING id`,
			[h.project, name, state === "running" ? new Date() : null],
		)
	)[0].id as number;
const stored = async (id: number) =>
	(await q("SELECT * FROM cards WHERE id = $1", [id]))[0];
/** Everything a refused move must keep. */
const everything = async () => ({
	...(await h.snapshot()),
	links: await links(),
	sprintLog: await q(
		`SELECT e.* FROM tracker_sprint_events AS e
		 JOIN tracker_sprints AS s ON s.id = e.sprint_id
		 JOIN tracker_projects AS p ON p.id = s.project_id
		 WHERE p.workspace_id = $1 ORDER BY e.id`,
		[h.fx.workspaceId],
	),
});
const set = (id: number, column: string, value: unknown) =>
	q(`UPDATE cards SET ${column} = $2 WHERE id = $1`, [id, value]);
const putInSprint = (id: number, sprintId: number) =>
	q("UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1", [
		id,
		sprintId,
	]);

const KINDS = ["board", "tracker"] as const;
type Kind = (typeof KINDS)[number];

/** A Task of the project with the route that edits its kind. */
const task = (kind: Kind, title = "Dark mode") =>
	kind === "board" ? h.task(title) : h.unplacedTask(title);
const patch = (kind: Kind, item: Item, body: object) =>
	h.patch(
		kind === "board" ? `/cards/${item.id}` : `/work-items/${item.key}`,
		body,
	);
const placement = (kind: Kind) =>
	kind === "board" ? { id: h.fx.columnId, name: expect.any(String) } : null;

/** Expects this answer, with nothing stored or published. */
async function keeps(
	send: () => Promise<{ status: number; body: any }>,
	status: number,
	body: object,
) {
	const before = await everything();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
	expect(await everything()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
	return res;
}
const asks = (
	send: () => Promise<{ status: number; body: any }>,
	move: object = {},
) => keeps(send, 409, { code: "project_move", move });

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	other = await h.insertProject("Release");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION).each(KINDS)(
	"moving a %s task out of its project",
	(kind) => {
		/** A Task with everything a move takes along or away. */
		async function grouped() {
			const item = await task(kind);
			const epic = await h.epic("Checkout");
			const build = await phase("Build");
			const running = await sprint("Sprint 1", "running");
			await q("UPDATE cards SET epic_id = $2, phase_id = $3 WHERE id = $1", [
				item.id,
				epic.id,
				build,
			]);
			await putInSprint(item.id, running);
			const palette = await h.subtask(item.key, "Palette");
			const contrast = await h.subtask(item.key, "Contrast");
			const gone = await h.subtask(item.key, "Deleted");
			await set(gone.id, "deleted_at", new Date());
			const first = await h.task("First");
			const last = await h.task("Last");
			await link(first, item);
			await link(item, last);
			await link(first, last);
			return { item, epic, build, running, palette, contrast, first, last };
		}
		const ref = ({ id, key, title }: Item) => ({ id, key, title });

		it("lists what comes along and what goes, and changes nothing", async () => {
			const g = await grouped();
			const move = {
				token: expect.any(String),
				task: { key: g.item.key, title: "Dark mode" },
				from: { id: h.project, name: "Launch" },
				to: { id: other, name: "Release" },
				column: placement(kind),
				subtasks: [ref(g.palette), ref(g.contrast)],
				epic: { id: g.epic.id, key: g.epic.key, title: "Checkout" },
				phase: { id: g.build, name: "Build" },
				sprint: { id: g.running, name: "Sprint 1" },
				dependencies: [
					{ ...ref(g.first), direction: "blocked_by" },
					{ ...ref(g.last), direction: "blocks" },
				].sort((a, b) => a.id - b.id),
			};
			const res = await asks(() => patch(kind, g.item, { projectId: other }));
			expect(res.body).toEqual({
				error: expect.any(String),
				code: "project_move",
				move,
			});
			// Also with other fields, when it only leaves, and with an Epic named.
			await asks(
				() => patch(kind, g.item, { projectId: other, title: "New" }),
				move,
			);
			await asks(
				() => patch(kind, g.item, { projectId: other, epicId: null }),
				move,
			);
			await asks(() => patch(kind, g.item, { projectId: null }), {
				...move,
				to: null,
			});
		});

		it("asks even when nothing would be lost", async () => {
			const item = await task(kind);
			await asks(() => patch(kind, item, { projectId: other }), {
				subtasks: [],
				epic: null,
				phase: null,
				sprint: null,
				dependencies: [],
			});
		});

		it("names a planned sprint also while planning is off, never an ended one", async () => {
			const item = await task(kind);
			const planned = await sprint("Hidden");
			await putInSprint(item.id, planned);
			await q(
				"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
				[h.project],
			);
			await asks(() => patch(kind, item, { projectId: other }), {
				sprint: { id: planned, name: "Hidden" },
			});
			await q(
				"UPDATE tracker_sprints SET started_at = now(), ended_at = now() WHERE id = $1",
				[planned],
			);
			await asks(() => patch(kind, item, { projectId: other }), {
				sprint: null,
			});
		});

		it("moves everything together once it is confirmed", async () => {
			const g = await grouped();
			const lost = await h.task("Deleted partner");
			await link(lost, g.item);
			await set(lost.id, "deleted_at", new Date());
			const before = await stored(g.item.id);
			const child = await stored(g.palette.id);
			const partner = await stored(g.last.id);

			const res = await confirmMove((body) => patch(kind, g.item, body), {
				projectId: other,
				version: before.version,
			});
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({
				id: g.item.id,
				key: g.item.key,
				projectId: other,
				phaseId: null,
				epicId: null,
				sprintId: null,
				version: before.version + 1,
			});
			expect(await stored(g.item.id)).toEqual({
				...before,
				project_id: other,
				phase_id: null,
				epic_id: null,
				sprint_id: null,
				sprint_position: null,
				version: before.version + 1,
				updated_at: expect.anything(),
				plan_position: kind === "board" ? before.plan_position : 1024,
			});
			// Subtasks follow without a write of their own; nor is a partner written.
			expect(await stored(g.palette.id)).toEqual(child);
			expect(await stored(g.last.id)).toEqual(partner);
			for (const { projectId, epicId } of await h.listSubtasks(g.item.key))
				expect([projectId, epicId]).toEqual([other, null]);
			expect(await links()).toEqual([[g.first.id, g.last.id]]);
		});

		it("records the move, each listed link and the sprint's scope", async () => {
			const g = await grouped();
			const seen = async () =>
				q(
					`SELECT card_id, event_type, actor_id, payload FROM card_events
				 WHERE workspace_id = $1 ORDER BY id`,
					[h.fx.workspaceId],
				);
			const count = (await seen()).length;
			await confirmMove((body) => patch(kind, g.item, body), {
				projectId: null,
			});
			const actor_id = currentUser.id;
			const removed = (predecessor: Item, successor: Item) => ({
				card_id: successor.id,
				event_type: "tracker_dependency_removed",
				actor_id,
				payload: expect.objectContaining({
					projectId: h.project,
					predecessorId: predecessor.id,
					successorId: successor.id,
					cardTitle: successor.title,
					predecessorTitle: predecessor.title,
				}),
			});
			const added = (await seen()).slice(count);
			expect(added).toHaveLength(3);
			expect(added).toEqual(
				expect.arrayContaining([
					removed(g.first, g.item),
					removed(g.item, g.last),
					{
						card_id: g.item.id,
						event_type: kind === "board" ? "update" : "tracker_item_updated",
						actor_id,
						payload: expect.objectContaining({
							changed: ["project", "phase", "epic"],
						}),
					},
				]),
			);
			expect(
				await q(
					"SELECT kind, card_id, actor_id FROM tracker_sprint_events WHERE sprint_id = $1 AND kind <> 'added'",
					[g.running],
				),
			).toEqual([{ kind: "removed", card_id: g.item.id, actor_id }]);
		});

		it("takes an Epic and phase of the target, and never the old ones", async () => {
			const g = await grouped();
			const there = await h.epic("There", other);
			const ship = await phase("Ship", other);
			for (const [body, error] of [
				[
					{ projectId: other, epicId: g.epic.id },
					"Choose an Epic from this task's project.",
				],
				[
					{ projectId: null, epicId: g.epic.id },
					"Choose a project before an Epic.",
				],
				[
					{ projectId: other, phaseId: g.build },
					"phase must belong to the selected project",
				],
			] as const)
				await keeps(() => patch(kind, g.item, body), 400, { error });
			const res = await confirmMove((body) => patch(kind, g.item, body), {
				projectId: other,
				epicId: there.id,
				phaseId: ship,
			});
			expect(res.status).toBe(200);
			expect(await stored(g.item.id)).toMatchObject({
				project_id: other,
				epic_id: there.id,
				phase_id: ship,
				sprint_id: null,
			});
		});

		it("answers a stale version before it asks or moves", async () => {
			const { item } = await grouped();
			const { version } = await stored(item.id);
			const asked = await asks(() =>
				patch(kind, item, { projectId: other, version }),
			);
			for (const confirmed of [undefined, asked.body.move.token])
				await keeps(
					() =>
						patch(kind, item, {
							projectId: other,
							version: version + 1,
							confirmMove: confirmed,
						}),
					409,
					{ code: "version_conflict" },
				);
		});

		it("asks again when the preview no longer matches", async () => {
			const g = await grouped();
			const third = await h.insertProject("Third");
			const twin = await sprint("Sprint 1");
			const again = await phase("Ship");
			const changes: [string, () => Promise<unknown>][] = [
				["a new Subtask", () => h.subtask(g.item.key, "Late")],
				[
					"a deleted Subtask",
					() => set(g.contrast.id, "deleted_at", new Date()),
				],
				[
					"another Epic",
					async () => set(g.item.id, "epic_id", (await h.epic("Checkout")).id),
				],
				["another phase", () => set(g.item.id, "phase_id", again)],
				["another sprint of that name", () => putInSprint(g.item.id, twin)],
				["a new link", async () => link(await h.task("New"), g.item)],
				[
					"a link gone",
					() =>
						q("DELETE FROM tracker_dependencies WHERE successor_id = $1", [
							g.last.id,
						]),
				],
			];
			if (kind === "board")
				changes.push([
					"another column",
					async () =>
						set(g.item.id, "column_id", await h.insertColumn("Doing")),
				]);
			for (const [name, change] of changes) {
				const asked = await asks(() =>
					patch(kind, g.item, { projectId: other }),
				);
				const { token } = asked.body.move;
				await change();
				const fresh = await asks(() =>
					patch(kind, g.item, { projectId: other, confirmMove: token }),
				);
				expect([name, fresh.body.move.token === token]).toEqual([name, false]);
			}
			// Nor does the yes for one target count for another.
			const asked = await asks(() => patch(kind, g.item, { projectId: other }));
			for (const projectId of [third, null])
				await asks(() =>
					patch(kind, g.item, {
						projectId,
						confirmMove: asked.body.move.token,
					}),
				);
		});

		it("gives a first project and changes within a project without asking", async () => {
			const item = await task(kind);
			const child = await h.subtask(item.key);
			const ship = await phase("Ship");
			await set(item.id, "project_id", null);
			const before = await stored(item.id);
			const first = await patch(kind, item, { projectId: h.project });
			expect(first.status).toBe(200);
			expect(await stored(item.id)).toEqual({
				...before,
				project_id: h.project,
				version: before.version + 1,
				updated_at: expect.anything(),
				plan_position: kind === "board" ? before.plan_position : 1024,
			});
			expect((await h.item(child.key)).projectId).toBe(h.project);
			for (const body of [
				{ projectId: h.project },
				{ projectId: h.project, phaseId: ship },
				{ phaseId: null },
				{ title: "Renamed" },
			])
				expect((await patch(kind, item, body)).status).toBe(200);
		});

		it("asks for the move first, then for the Done Epic it joins", async () => {
			const item = await task(kind);
			const there = await h.epic("There", other);
			await h.setSlot(there.id, "done");
			const body = { projectId: other, epicId: there.id };
			const asked = await asks(() => patch(kind, item, body));
			const confirmed = { ...body, confirmMove: asked.body.move.token };
			const reopen = await keeps(() => patch(kind, item, confirmed), 409, {
				code: "completed_ancestors",
			});
			const reopenAncestors = reopen.body.ancestors.map(
				({ id, version }: { id: number; version: number }) => ({ id, version }),
			);
			// An outdated yes to the move does not reopen the Epic either.
			await asks(() =>
				patch(kind, item, { ...body, confirmMove: "old", reopenAncestors }),
			);
			const res = await patch(kind, item, { ...confirmed, reopenAncestors });
			expect(res.status).toBe(200);
			expect(await stored(item.id)).toMatchObject({
				project_id: other,
				epic_id: there.id,
			});
		});

		it("sees a link that is being added, and waits for one being removed", async () => {
			const item = await task(kind);
			const partner = await h.task("Partner");
			const adding = await during(
				[
					["SELECT 1 FROM cards WHERE id = $1 FOR SHARE", [item.id]],
					[
						`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
					 VALUES ($1, $2, $3)`,
						[partner.id, item.id, h.project],
					],
				],
				() => patch(kind, item, { projectId: other }),
			);
			expect(adding.body.move.dependencies).toEqual([
				{ ...ref(partner), direction: "blocked_by" },
			]);
			const confirmed = {
				projectId: other,
				confirmMove: adding.body.move.token,
			};
			const removing = await during(
				[
					[
						"DELETE FROM tracker_dependencies WHERE successor_id = $1",
						[item.id],
					],
				],
				() => patch(kind, item, confirmed),
				{ waits: false },
			);
			expect(removing.body).toMatchObject({
				code: "project_move",
				move: { dependencies: [] },
			});
			expect((await stored(item.id)).project_id).toBe(h.project);
		});

		it("rejects a confirmation that is not a string", async () => {
			const item = await task(kind);
			await keeps(
				() => patch(kind, item, { projectId: other, confirmMove: 1 }),
				400,
				{ error: "confirmMove must be the token of a preview" },
			);
		});
	},
);

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"moving a Task without a column",
	() => {
		it("asks when a phase alone takes it to another project", async () => {
			const item = await h.unplacedTask();
			const here = await phase("Build");
			const there = await phase("Ship", other);
			await asks(() => patch("tracker", item, { phaseId: there }), {
				to: { id: other, name: "Release" },
			});
			for (const phaseId of [here, null])
				expect((await patch("tracker", item, { phaseId })).status).toBe(200);
			const moved = await h.confirmedPatch(`/work-items/${item.key}`, {
				phaseId: there,
			});
			expect(moved.body).toMatchObject({ projectId: other, phaseId: there });
			await set(item.id, "project_id", null);
			await set(item.id, "phase_id", null);
			const first = await patch("tracker", item, { phaseId: there });
			expect(first.status).toBe(200);
		});

		it("completes it in the same change, and puts it last in its new phase", async () => {
			const running = await sprint("Sprint 1", "running");
			const last = await h.unplacedTask("Last there", 9002);
			await set(last.id, "project_id", other);
			await set(last.id, "plan_position", 5000);
			const item = await h.unplacedTask();
			await putInSprint(item.id, running);
			await set(item.id, "epic_id", (await h.epic()).id);
			const res = await h.confirmedPatch(`/work-items/${item.key}`, {
				statusId: await h.statusId("done"),
				projectId: other,
			});
			expect(res.status).toBe(200);
			const row = await stored(item.id);
			expect(row).toMatchObject({ project_id: other, epic_id: null });
			expect(row.completed_at).not.toBeNull();
			expect(Number(row.plan_position)).toBeGreaterThan(5000);
			expect(
				(
					await q(
						"SELECT kind FROM tracker_sprint_events WHERE sprint_id = $1 AND card_id = $2 AND kind <> 'added'",
						[running, item.id],
					)
				).map(({ kind }) => kind),
			).toEqual(["removed"]);
		});

		it("never places a Subtask", async () => {
			const child = await h.subtask((await h.task()).key);
			await set(child.id, "column_id", null);
			const there = await phase("Ship", other);
			for (const body of [
				{ projectId: other },
				{ projectId: null },
				{ phaseId: there },
				{ epicId: (await h.epic()).id },
			])
				await keeps(() => patch("tracker", child, body), 400, {
					error: "A Subtask follows its Task's project, phase and Epic.",
				});
		});

		it("refuses a project or phase that is deleted while it waits", async () => {
			const item = await h.unplacedTask();
			const there = await phase("Ship", other);
			const lock: [string, unknown[]] = [
				"SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE",
				[h.fx.workspaceId],
			];
			const before = await stored(item.id);
			for (const [table, id, error] of [
				["tracker_phases", there, "phase must belong to this workspace"],
				["tracker_projects", other, "project must belong to this workspace"],
			] as const) {
				const res = await during(
					[
						lock,
						[`UPDATE ${table} SET deleted_at = now() WHERE id = $1`, [id]],
					],
					() =>
						patch("tracker", item, {
							projectId: other,
							...(table === "tracker_phases" && { phaseId: there }),
						}),
				);
				expect([res.status, res.body.error]).toEqual([400, error]);
			}
			expect(await stored(item.id)).toEqual(before);
		});
	},
);
