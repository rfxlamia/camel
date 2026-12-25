// #472 (R1, R7): a project's effective workflow is its own live columns, else
// the workspace's. The board read and every way to create use it.
import "dotenv/config";
import { Client } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../db/kysely.js";
import {
	deleteProjects,
	insertProject,
	insertProjectColumns,
} from "../../lib/project-workflow.test-support.js";
import {
	BACKLOG_CHANGED_MESSAGE,
	lockTaskBacklog,
	NO_BACKLOG_MESSAGE,
	WIP_FULL_MESSAGE,
} from "../../lib/task-create-backlog.js";
import {
	app,
	insertColumns,
	installDatabaseHooks,
	pool,
	request,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const base = `/api/workspaces/${WORKSPACE_ID}`;

async function fixture() {
	const shared = await insertColumns([
		{ title: "Backlog", position: 1000, isDone: false },
		{ title: "Done", position: 2000, isDone: true },
	]);
	const release = await insertProject(WORKSPACE_ID, "Release");
	const support = await insertProject(WORKSPACE_ID, "Support");
	const own = await insertProjectColumns(WORKSPACE_ID, support, [
		{ title: "Working" },
		{ title: "Inbox", role: "backlog", wipLimit: 2 },
		{ title: "Shipped", isDone: true },
	]);
	return { shared, release, support, own, inbox: own[1] };
}

const columnOf = async (title: string) =>
	(
		await pool.query(
			"SELECT column_id FROM cards WHERE workspace_id = $1 AND title = $2",
			[WORKSPACE_ID, title],
		)
	).rows[0]?.column_id;

const createCard = (title: string, projectId?: number) =>
	request(app).post(`${base}/cards`).send({ title, projectId });

const createItem = (title: string, projectId?: number) =>
	request(app).post(`${base}/tracker/items`).send({ title, projectId });

const createSubtask = (key: string, title: string) =>
	request(app).post(`${base}/tracker/items/${key}/subtasks`).send({ title });

async function board(query = "") {
	const res = await request(app).get(`${base}/board${query}`);
	expect(res.status).toBe(200);
	return res.body.columns as Array<{ id: number; cards: { title: string }[] }>;
}

/** How many statements a request sends to the database. */
async function statements(run: () => Promise<unknown>) {
	const spy = vi.spyOn(Client.prototype, "query");
	try {
		await run();
		return spy.mock.calls.length;
	} finally {
		spy.mockRestore();
	}
}

describe.skipIf(!process.env.RUN_INTEGRATION)("effective workflow", () => {
	// The hooks above have removed the cards and columns by now.
	beforeEach(() => deleteProjects(WORKSPACE_ID));

	it("gives the board the workspace columns, or a project's effective ones", async () => {
		const f = await fixture();
		await createCard("Own", f.support).expect(201);
		await createCard("Shared", f.release).expect(201);

		for (const query of ["", `?projectId=${f.release}`, "?projectId=999999"]) {
			const columns = await board(query);
			expect(columns.map((c) => c.id)).toEqual(f.shared);
			expect(columns.flatMap((c) => c.cards).map((c) => c.title)).toEqual([
				"Shared",
			]);
		}
		const own = await board(`?projectId=${f.support}&subtasks=1`);
		expect(own.map((c) => c.id)).toEqual(f.own);
		expect(own.flatMap((c) => c.cards).map((c) => c.title)).toEqual(["Own"]);
		const { body } = await request(app)
			.get(`${base}/board?projectId=${f.support}`)
			.expect(200);
		expect(body.ownWorkflowProjectIds).toEqual([f.support]);
		expect(body.columns[0].projectId).toBe(f.support);
		const shared = await request(app).get(`${base}/board`).expect(200);
		expect(shared.body.columns[0].projectId).toBeNull();
		await request(app).get(`${base}/board?projectId=x`).expect(400);
		await request(app).get(`${base}/board?projectId=`).expect(400);
	});

	it("reads a project's board with as many statements as the workspace's", async () => {
		const f = await fixture();
		await createCard("Own", f.support).expect(201);
		const workspace = await statements(() => board());
		expect(await statements(() => board(`?projectId=${f.support}`))).toBe(
			workspace,
		);
	});

	it("creates Tasks and Subtasks in the Backlog of their workflow", async () => {
		const f = await fixture();
		const parent = await createCard("Card", f.support).expect(201);
		await createItem("Item", f.support).expect(201);
		await createSubtask(parent.body.key, "Sub").expect(201);
		for (const title of ["Card", "Item", "Sub"]) {
			expect(await columnOf(title)).toBe(f.inbox);
		}
		await createCard("No project").expect(201);
		await createItem("Inherited", f.release).expect(201);
		expect(await columnOf("No project")).toBe(f.shared[0]);
		expect(await columnOf("Inherited")).toBe(f.shared[0]);
		// GitHub issues have no project.
		expect(
			await db
				.transaction()
				.execute((trx) => lockTaskBacklog(trx, WORKSPACE_ID)),
		).toMatchObject({ kind: "ready", column: { id: f.shared[0] } });
	});

	it("rejects a creation when the project's Backlog is full or missing", async () => {
		const f = await fixture();
		await createCard("One", f.support).expect(201);
		await createCard("Two", f.support).expect(201);
		for (const create of [createCard, createItem]) {
			const full = await create("Three", f.support);
			expect(full.status).toBe(409);
			expect(full.body.error).toBe(WIP_FULL_MESSAGE);
		}
		await pool.query("UPDATE columns SET status_role = 'todo' WHERE id = $1", [
			f.inbox,
		]);
		for (const create of [createCard, createItem]) {
			const missing = await create("Three", f.support);
			expect(missing.status).toBe(409);
			expect(missing.body.error).toBe(NO_BACKLOG_MESSAGE);
		}
	});

	it("refuses a Subtask whose Task changed project meanwhile", async () => {
		const f = await fixture();
		const task = await createItem("Task", f.support).expect(201);
		// Unplaced, so that only the Subtask depends on the project.
		await pool.query(
			"UPDATE cards SET column_id = NULL WHERE title = 'Task' AND workspace_id = $1",
			[WORKSPACE_ID],
		);
		const holder = await pool.connect();
		try {
			await holder.query("BEGIN");
			await holder.query("SELECT 1 FROM columns WHERE id = $1 FOR UPDATE", [
				f.inbox,
			]);
			const creating = createSubtask(task.body.key, "Late").then((r) => r);
			await vi.waitFor(async () => {
				const { rows } = await pool.query(
					`SELECT count(*)::int AS n FROM pg_stat_activity
					 WHERE datname = current_database() AND wait_event_type = 'Lock'`,
				);
				expect(rows[0].n).toBe(1);
			});
			await holder.query("UPDATE cards SET project_id = $2 WHERE id = $1", [
				task.body.id,
				f.release,
			]);
			await holder.query("COMMIT");
			const res = await creating;
			expect(res.status).toBe(409);
			expect(res.body.error).toBe(BACKLOG_CHANGED_MESSAGE);
		} finally {
			await holder.query("ROLLBACK").catch(() => undefined);
			holder.release();
		}
		expect(await columnOf("Late")).toBeUndefined();
	});
});
