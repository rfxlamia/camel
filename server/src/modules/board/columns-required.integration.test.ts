// #472 (R4): the last Backlog and Done column cannot be deleted or lose its role.
import "dotenv/config";
import { describe, expect, it } from "vitest";
import {
	app,
	insertColumns,
	installDatabaseHooks,
	mockPublishEvent,
	pool,
	request,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const at = (id: number) => `/api/workspaces/${WORKSPACE_ID}/columns/${id}`;
const BACKLOG = "A workflow needs at least one Backlog column";
const DONE = "A workflow needs at least one Done column";

async function stored() {
	const { rows } = await pool.query(
		`SELECT id, is_done, status_role, retired_at FROM columns
		 WHERE workspace_id = $1 ORDER BY id`,
		[WORKSPACE_ID],
	);
	return rows;
}

const workflow = () =>
	insertColumns([
		{ title: "Inbox", position: 1000, isDone: false },
		{ title: "Doing", position: 2000, isDone: false },
		{ title: "Done", position: 3000, isDone: true },
	]);

describe.skipIf(!process.env.RUN_INTEGRATION)("required columns", () => {
	it("refuses every change that removes the last Backlog or Done", async () => {
		const [inbox, , done] = await workflow();
		const before = await stored();
		const refusals = [
			[request(app).delete(at(inbox)), BACKLOG],
			[request(app).delete(at(done)), DONE],
			[request(app).patch(at(inbox)).send({ statusRole: "todo" }), BACKLOG],
			[request(app).patch(at(inbox)).send({ isDone: true }), BACKLOG],
			[request(app).patch(at(done)).send({ isDone: false }), DONE],
		] as const;

		for (const [send, error] of refusals) {
			const res = await send;
			expect(res.status).toBe(409);
			expect(res.body).toEqual({ error, code: "required_column" });
		}
		expect(await stored()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	});

	it("moves Done to another column, unless that is the only Backlog", async () => {
		const [inbox, doing, done] = await workflow();
		await request(app).patch(at(doing)).send({ isDone: true }).expect(200);
		// The former Done column returns with the role Backlog.
		await pool.query(
			"UPDATE columns SET status_role = 'backlog' WHERE id = $1",
			[doing],
		);
		const res = await request(app).patch(at(inbox)).send({ isDone: true });
		expect(res.body.error).toBe(BACKLOG);
		await request(app).patch(at(done)).send({ isDone: true }).expect(200);
	});

	it("lets a workflow with a gap be changed and repaired", async () => {
		const [first, second] = await insertColumns([
			{ title: "Todo", position: 1000, isDone: false, statusRole: "todo" },
			{ title: "Doing", position: 2000, isDone: false },
		]);
		await request(app).patch(at(first)).send({ title: "Next" }).expect(200);
		await request(app)
			.patch(at(first))
			.send({ statusRole: "backlog" })
			.expect(200);
		await request(app).patch(at(second)).send({ isDone: true }).expect(200);
	});

	it("keeps one of two Backlog columns deleted at the same time", async () => {
		const [first, second] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false },
			{ title: "Ideas", position: 2000, isDone: false, statusRole: "backlog" },
		]);
		const answers = await Promise.all([
			request(app).delete(at(first)),
			request(app).delete(at(second)),
		]);
		expect(answers.map((res) => res.status).sort()).toEqual([204, 409]);
		expect((await stored()).filter((row) => !row.retired_at)).toHaveLength(1);
	});
});
