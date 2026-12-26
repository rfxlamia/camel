// #564: lists, pickers and figures leave an archived project out, and a direct
// link still opens its work.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-archive-readers.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => {
	process.env.FOCUS_MODE_ENABLED = "true";
	return {
		currentUser: { id: 0, username: "", displayName: "" },
		mockPublishEvent: vi.fn(),
	};
});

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

import request from "supertest";
import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { createAgentRouter, deleteCardsForBoard } from "../agent/index.js";
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import { attach, useFolder } from "./purge-harness.test-support.js";
import { createSubtaskHarness, q } from "./subtask-harness.test-support.js";

const BASE = 55780;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const p = createProjectLifecycleHarness(h, m);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("DELETE FROM focus_sessions WHERE workspace_id = $1", [
		h.fx.workspaceId,
	]);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

/** Everything of the archived project is called Hidden, the rest Shown. */
async function twoProjects({ own = false } = {}) {
	await q("UPDATE tracker_projects SET name = 'Hidden project' WHERE id = $1", [
		h.project,
	]);
	const f = await p.fullProject({ own });
	const shown = await h.insertProject("Shown project");
	const other = await h.task("Shown Task", { projectId: shown });
	const sub = await h.subtask(other.key, "Shown Subtask");
	const hidden = [
		[f.board, "Hidden Task"],
		[f.sub, "Hidden Subtask"],
		[f.loose, "Hidden loose"],
		[f.finished, "Hidden finished"],
	] as const;
	for (const [item, title] of hidden)
		await q("UPDATE cards SET title = $2 WHERE id = $1", [item.id, title]);
	for (const { id } of [f.board, f.sub, f.loose, f.finished, other, sub]) {
		await q(
			"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
			[id, h.fx.member.id],
		);
	}
	// Overdue, and in progress for long.
	await q(
		`UPDATE cards SET due_date = '2026-01-05', end_date = '2026-01-05',
			started_at = now() - interval '20 days' WHERE id = ANY($1)`,
		[[f.board.id, f.loose.id, other.id]],
	);
	await q(
		"INSERT INTO card_comments (card_id, workspace_id, author_id, body) VALUES ($1, $2, $3, 'Hi')",
		[other.id, h.fx.workspaceId, h.fx.member.id],
	);
	await q("UPDATE tracker_sprints SET name = 'Hidden sprint' WHERE id = $1", [
		f.planned,
	]);
	await q(
		"UPDATE columns SET title = 'Hidden column ' || id WHERE project_id = $1",
		[h.project],
	);
	return { ...f, shown, other };
}

const api = (path: string) => request(h.app).get(`/api${path}`);

run("lists while a project is archived", () => {
	const LISTS: Record<string, () => Promise<request.Response>> = {
		"the Board": () => h.get("/board"),
		"the Board with Subtasks": () => h.get("/board?subtasks=1"),
		"the list of work items": () => h.get("/work-items"),
		"the search of work items": () => h.get("/work-items?q=n"),
		"My Work, active": async () => api("/my-work?scope=active"),
		"My Work, all": async () => api("/my-work?scope=all"),
		"the My Work count": async () => api("/my-work/count"),
		workload: () => h.get("/workload"),
		attention: () => h.get("/workload/attention"),
		"a member's open items": () =>
			h.get(`/workload/members/${h.fx.member.id}/items`),
		capacity: () => h.get("/workload/capacity"),
		messages: () => h.get("/messages/threads"),
		"the search of Tasks and projects": () => h.get("/search?q=n"),
		starred: () => h.get("/stars"),
		"open sprints": () => h.get("/tracker/sprints"),
	};
	const read = async () => {
		const answers: Record<string, unknown> = {};
		for (const [name, get] of Object.entries(LISTS)) {
			const res = await get();
			expect(res.status, name).toBe(200);
			answers[name] = res.body;
		}
		return answers;
	};
	const naming = (answers: Record<string, unknown>, word: string) =>
		Object.keys(answers).filter((name) =>
			JSON.stringify(answers[name]).includes(word),
		);

	it.each([
		{ own: false },
		{ own: true },
	])("leave its work out, and show it again after (own columns: $own)", async ({
		own,
	}) => {
		const f = await twoProjects({ own });
		for (const [kind, id] of [
			["project", f.project],
			["task", f.board.id],
			["task", f.other.id],
		])
			await request(h.app).put(h.at(`/stars/${kind}/${id}`));
		const before = await read();
		// Only counts name nothing.
		const named = Object.keys(LISTS).filter(
			(name) => !["the My Work count", "capacity"].includes(name),
		);
		expect(naming(before, "Hidden").sort()).toEqual(named.sort());

		await p.archived();
		const during = await read();
		expect(naming(during, "Hidden")).toEqual([]);
		const withOther = named.filter((name) => name !== "open sprints");
		expect(naming(during, "Shown").sort()).toEqual(withOther.sort());
		expect(during["the My Work count"]).toMatchObject({
			count: 2,
			nudge: { overdue: 1 },
		});
		expect(during["the Board with Subtasks"]).toMatchObject({
			ownWorkflowProjectIds: [],
			columns: expect.arrayContaining([
				expect.objectContaining({ id: h.fx.columnId, subtaskCount: 1 }),
			]),
		});

		await p.unarchive();
		expect(await read()).toEqual(before);
	});

	it("leave out what somebody has a Focus session on", async () => {
		const f = await twoProjects();
		await focus(f.board.id);
		const report = async () =>
			JSON.stringify((await h.get("/workload/capacity")).body);
		expect(await report()).toContain("Hidden Task");
		await p.archived();
		expect(await report()).not.toContain("Hidden Task");
	});

	it("leave its Tasks out of an agent board", async () => {
		const f = await twoProjects();
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'x') RETURNING id`,
			[h.fx.workspaceId, h.fx.member.id],
		);
		const column = await h.insertColumn("Agent");
		await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
			column,
			board.id,
		]);
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [
			f.finished.id,
			column,
		]);
		const titles = async () => (await h.get(`/agent/boards/${board.id}`)).text;
		h.app.use("/api", createAgentRouter());
		expect(await titles()).toContain("Hidden finished");
		await p.archived();
		expect(await titles()).not.toContain("Hidden");
	});

	it("keep its Tasks when an agent board is made anew", async () => {
		const f = await twoProjects();
		const shown = await h.task("On that board", { projectId: f.shown });
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'x') RETURNING id`,
			[h.fx.workspaceId, h.fx.member.id],
		);
		const column = await h.insertColumn("Agent");
		await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
			column,
			board.id,
		]);
		await q("UPDATE cards SET column_id = $2 WHERE id = ANY($1)", [
			[f.finished.id, shown.id],
			column,
		]);
		const folder = await useFolder();
		try {
			const kept = await attach(folder.storage, f.finished.id);
			const gone = await attach(folder.storage, shown.id);
			await p.archived();
			const rows = await p.projectRows();
			await deleteCardsForBoard(db, board.id);
			expect(await p.projectRows()).toEqual(rows);
			expect(await folder.storage.has(kept.originalPath)).toBe(true);
			expect(await folder.storage.has(gone.originalPath)).toBe(false);
			expect(
				await q("SELECT id FROM cards WHERE column_id = $1", [column]),
			).toEqual([{ id: f.finished.id }]);
		} finally {
			await folder.remove();
		}
	});

	it("do not offer it as a target of a move", async () => {
		const f = await twoProjects();
		await p.archived();
		const asked = await h.patch(`/cards/${f.other.id}`, {
			projectId: null,
			version: f.other.version,
		});
		expect(asked.status).toBe(409);
		expect(
			asked.body.move.projects.map(({ name }: { name: string }) => name),
		).toEqual(["Shown project"]);
	});

	it("keep the project's own columns on its own Board", async () => {
		const f = await twoProjects({ own: true });
		const columns = async () =>
			(await h.get(`/board?projectId=${f.project}`)).body.columns.map(
				({ id }: { id: number }) => id,
			);
		expect(await columns()).toEqual(f.columns);
		await p.archived();
		expect(await columns()).toEqual(f.columns);
	});
});

const focus = (taskId: number, body: object = { action: "focus" }) =>
	h.post("/focus-session", { source: "board", taskId, ...body });

run("an item of an archived project", () => {
	it("opens by its link and says that it is archived", async () => {
		const f = await twoProjects();
		const ws = h.fx.workspaceId;
		const links = [
			() => h.get(`/cards/${f.board.id}`),
			() => h.get(`/work-items/${f.board.key}`),
			() => h.get(`/work-items/${f.sub.key}`),
			() => h.get(`/work-items/${f.loose.key}`),
			async () => api(`/my-work/${ws}/board/${f.board.key}`),
		];
		const marks = async () => {
			const found = [];
			for (const open of links) {
				const res = await open();
				expect(res.status).toBe(200);
				expect(JSON.stringify(res.body)).toContain("Hidden");
				found.push(JSON.stringify(res.body).includes('"projectArchived":true'));
			}
			return found;
		};
		expect(await marks()).toEqual(links.map(() => false));
		await p.archived();
		expect(await marks()).toEqual(links.map(() => true));
		expect((await h.get(`/messages/threads/${f.board.id}`)).status).toBe(200);
		expect((await h.get(`/work-items/${f.other.key}`)).body).not.toHaveProperty(
			"projectArchived",
		);
	});

	it("says so with its comments and checklist, and one project can be listed", async () => {
		const f = await twoProjects();
		const answers = async () => [
			(await h.get(`/cards/${f.board.id}/comments`)).body.projectArchived,
			(await h.get(`/cards/${f.board.id}/checklist`)).body.projectArchived,
		];
		const listed = async (project: unknown) =>
			(await h.get(`/work-items?projectId=${project}`)).body
				.map(({ title }: { title: string }) => title)
				.sort();
		const own = ["Hidden Task", "Hidden finished", "Hidden loose"];
		expect(await answers()).toEqual([undefined, undefined]);
		expect(await listed(f.project)).toEqual(own);
		await p.archived();
		expect(await answers()).toEqual([true, true]);
		expect(await listed(f.project)).toEqual(own);
		expect(await listed(f.shown)).toEqual(["Shown Task"]);
		expect((await h.get("/work-items?projectId=x")).status).toBe(400);
	});

	it("starts no Focus session, and one that runs can end", async () => {
		const f = await twoProjects();
		const started = await focus(f.board.id);
		expect(started.status).toBe(201);
		await p.archived();
		const refusal = {
			error: "This project is archived. Bring it back to change it.",
			code: "project_archived",
		};
		const { id, version } = started.body.session;
		const other = await focus(f.finished.id, {
			action: "switch",
			sessionId: id,
			version,
		});
		expect(other.body).toEqual(refusal);
		expect(other.status).toBe(409);
		expect((await h.get("/focus-session")).body.session).toMatchObject({ id });
		const ended = await h.patch("/focus-session", {
			action: "finish",
			sessionId: id,
			version,
		});
		expect(ended.status).toBe(200);
		for (const action of ["focus", "switch"]) {
			const again = await focus(f.board.id, { action });
			expect(again.body).toEqual(refusal);
			expect(again.status).toBe(409);
		}
		expect(
			(
				await h.post("/focus-session", {
					action: "focus",
					source: "tracker",
					taskId: f.loose.id,
				})
			).body,
		).toEqual(refusal);
		expect((await focus(f.other.id)).status).toBe(201);
	});
});
