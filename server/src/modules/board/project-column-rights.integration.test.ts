// #472 (R3, R4): who may change the columns of a project, and of the workspace.
import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	deleteProjects,
	insertProject,
	insertProjectColumns,
} from "../../lib/project-workflow.test-support.js";
import {
	app,
	insertColumns,
	installDatabaseHooks,
	mockTestUser,
	pool,
	request,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const base = `/api/workspaces/${WORKSPACE_ID}`;

async function actAs(role: "owner" | "admin" | "member") {
	await pool.query(
		"UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id = $2",
		[WORKSPACE_ID, mockTestUser.id, role],
	);
}

async function appoint(projectId: number) {
	await pool.query(
		`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
		 VALUES ($1, $2, $3)`,
		[projectId, WORKSPACE_ID, mockTestUser.id],
	);
}

async function fixture() {
	const [backlog, todo] = await insertColumns([
		{ title: "Backlog", position: 10, isDone: false },
		{ title: "Todo", position: 20, isDone: false },
		{ title: "Done", position: 30, isDone: true },
	]);
	const support = await insertProject(WORKSPACE_ID, "Support");
	const [inbox, working] = await insertProjectColumns(WORKSPACE_ID, support, [
		{ title: "Inbox", role: "backlog" },
		{ title: "Working" },
		{ title: "Shipped", isDone: true },
	]);
	return { backlog, todo, support, inbox, working };
}

const liveColumn = async (id: number) =>
	(
		await pool.query(
			"SELECT title, wip_limit FROM columns WHERE id = $1 AND retired_at IS NULL",
			[id],
		)
	).rows[0];

/** Every route that reads or changes one column, or adds one. */
const routes = (column: number, projectId?: number) => [
	() => request(app).post(`${base}/columns`).send({ title: "New", projectId }),
	() => request(app).patch(`${base}/columns/${column}`).send({ wipLimit: 3 }),
	() =>
		request(app)
			.patch(`${base}/columns/${column}`)
			.send({ statusRole: "todo" }),
	() => request(app).get(`${base}/columns/${column}/deletion`),
	() => request(app).delete(`${base}/columns/${column}`),
];

const statuses = async (calls: ReturnType<typeof routes>) => {
	const seen: number[] = [];
	for (const call of calls) seen.push((await call()).status);
	return seen;
};

describe.skipIf(!process.env.RUN_INTEGRATION)("column rights", () => {
	beforeEach(async () => {
		await deleteProjects(WORKSPACE_ID);
		// The membership outlives a test, and so does its role.
		await actAs("owner");
	});

	afterAll(() => actAs("owner"));

	it("refuses a member every change to a project's columns", async () => {
		const f = await fixture();
		await actAs("member");
		for (const call of routes(f.working, f.support)) {
			const res = await call();
			expect(res.status).toBe(403);
			expect(res.body.error).toBe(
				"Only Owners, Admins and this project's managers can change its columns.",
			);
		}
		expect(await liveColumn(f.working)).toEqual({
			title: "Working",
			wip_limit: null,
		});
	});

	it("lets any member change workspace columns", async () => {
		const f = await fixture();
		await actAs("member");
		expect(await statuses(routes(f.todo))).toEqual([201, 200, 200, 200, 204]);
	});

	it.each([
		"owner",
		"admin",
		"manager",
	] as const)("lets the %s change a project's columns", async (who) => {
		const f = await fixture();
		await actAs(who === "manager" ? "member" : who);
		if (who === "manager") await appoint(f.support);
		expect(await statuses(routes(f.working, f.support))).toEqual([
			201, 200, 200, 200, 204,
		]);
	});

	it("adds a column after the project's last one", async () => {
		const f = await fixture();
		const res = await request(app)
			.post(`${base}/columns`)
			.send({ title: "Review", projectId: f.support })
			.expect(201);
		const { rows } = await pool.query(
			"SELECT project_id, position FROM columns WHERE id = $1",
			[res.body.id],
		);
		expect(rows[0]).toEqual({ project_id: f.support, position: 4096 });
	});

	it("creates no first column for a project that inherits", async () => {
		await fixture();
		const release = await insertProject(WORKSPACE_ID, "Release");
		const res = await request(app)
			.post(`${base}/columns`)
			.send({ title: "New", projectId: release });
		expect(res.status).toBe(409);
		expect(res.body.code).toBe("workflow_inherited");
	});

	it("does not find the columns of a deleted project or a retired one", async () => {
		const f = await fixture();
		await pool.query("UPDATE columns SET retired_at = now() WHERE id = $1", [
			f.inbox,
		]);
		expect(await statuses(routes(f.inbox, f.support).slice(1))).toEqual([
			404, 404, 404, 404,
		]);
		await pool.query(
			"UPDATE tracker_projects SET deleted_at = now() WHERE id = $1",
			[f.support],
		);
		expect(await statuses(routes(f.working, f.support))).toEqual([
			404, 404, 404, 404, 404,
		]);
	});

	it("keeps the last column of a project, even with a gap", async () => {
		await fixture();
		const release = await insertProject(WORKSPACE_ID, "Release");
		const [only] = await insertProjectColumns(WORKSPACE_ID, release, [
			{ title: "Doing" },
		]);
		for (const call of [
			() => request(app).get(`${base}/columns/${only}/deletion`),
			() => request(app).delete(`${base}/columns/${only}`),
		]) {
			const res = await call();
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("required_column");
		}
		expect(await liveColumn(only)).toBeDefined();
	});
});
