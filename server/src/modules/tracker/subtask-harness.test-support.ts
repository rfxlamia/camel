// Shared setup of the Subtask integration suites (#476). The suite mocks auth,
// Redis and realtime itself, because vi.mock is hoisted per test file.
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { expect, type Mock } from "vitest";
import {
	type CollabFixture,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { waitUntilBlockedBy } from "../../lib/activity-atomicity.test-support.js";
import { confirmMove } from "../../lib/project-move.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

export type Item = {
	id: number;
	key: string;
	title: string;
	version: number;
	columnId?: number | null;
	projectId: number | null;
	epicId: number | null;
	phaseId: number | null;
	parent: { id: number; key: string; title: string } | null;
	subtasks: { done: number; total: number; canceled: number };
	status: { id: number; slot: string };
};

export type StoredCard = {
	item_type: string;
	parent_id: number | null;
	column_id: number | null;
	project_id: number | null;
	phase_id: number | null;
	epic_id: number | null;
	status_id: number;
	position: number;
	version: number;
	deleted_at: Date | null;
	done_at: Date | null;
};

export const q = async (text: string, params: unknown[] = []) =>
	(await pool.query(text, params)).rows;

export const keyNumber = (key: string) => Number(key.split("-").at(-1));

/** Runs `sql` in a transaction, `start` until it waits, then commits. */
export async function during(
	sql: [string, unknown[]][],
	start: () => Promise<request.Response>,
	{ after = [] as [string, unknown[]][], waits = true } = {},
) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		const { rows } = await client.query("SELECT pg_backend_pid() AS pid");
		for (const [text, params] of sql) await client.query(text, params);
		const pending = start();
		if (waits) await waitUntilBlockedBy(rows[0].pid);
		else await new Promise((resolve) => setTimeout(resolve, 150));
		for (const [text, params] of after) await client.query(text, params);
		await client.query("COMMIT");
		return await pending;
	} finally {
		await client.query("ROLLBACK").catch(() => undefined);
		client.release();
	}
}

export function createSubtaskHarness(
	base: number,
	currentUser: Record<string, unknown>,
) {
	const app = express();
	app.use(express.json());
	app.use(cookieParser());
	app.use("/api", api);
	app.use(createErrorHandler());

	const h = {
		app,
		fx: undefined as unknown as CollabFixture,
		project: 0,

		async reset(): Promise<void> {
			h.fx = await setupCollabFixture(base);
			await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [
				[h.fx.workspaceId, h.fx.foreignWorkspaceId],
			]);
			Object.assign(currentUser, h.fx.member);
			h.project = await h.insertProject("Launch");
		},
		at: (rest: string, ws?: number): string =>
			`/api/workspaces/${ws ?? h.fx.workspaceId}${rest}`,
		async insertProject(name: string, ws?: number): Promise<number> {
			const [row] = await q(
				`INSERT INTO tracker_projects (workspace_id, name, position)
				 VALUES ($1, $2, 1000) RETURNING id`,
				[ws ?? h.fx.workspaceId, name],
			);
			return row.id as number;
		},
		async insertColumn(
			title: string,
			{ role = "in_progress", isDone = false, position = 2000 } = {},
		): Promise<number> {
			const [row] = await q(
				`INSERT INTO columns (title, position, is_done, status_role, workspace_id)
				 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
				[title, position, isDone, role, h.fx.workspaceId],
			);
			return row.id as number;
		},
		async post(path: string, body: object): Promise<request.Response> {
			return request(app).post(h.at(path)).send(body);
		},
		async patch(path: string, body: object): Promise<request.Response> {
			return request(app).patch(h.at(path)).send(body);
		},
		/** A PATCH that takes a Task out of its project, asked and confirmed. */
		confirmedPatch: (path: string, body: object): Promise<request.Response> =>
			confirmMove((sent) => h.patch(path, sent), body),
		async get(path: string): Promise<request.Response> {
			return request(app).get(h.at(path));
		},
		/** A Task made through the API, in the first Backlog column. */
		async task(title = "Task", body?: object): Promise<Item> {
			const res = await h.post("/work-items", {
				title,
				...(body ?? { projectId: h.project }),
			});
			expect(res.status).toBe(201);
			return res.body as Item;
		},
		/** A keyed Task without a column. */
		async unplacedTask(title = "Unplaced", keyNo = 9001): Promise<Item> {
			const id = await insertCard(h.fx.workspaceId, null, title);
			await q(
				"UPDATE cards SET project_id = $2, key_number = $3 WHERE id = $1",
				[id, h.project, keyNo],
			);
			return h.item(`CW-${keyNo}`);
		},
		async epic(
			title = "Checkout",
			projectId?: number,
		): Promise<{ id: number; key: string; version: number }> {
			const res = await h.post(
				`/tracker/projects/${projectId ?? h.project}/epics`,
				{
					title,
				},
			);
			expect(res.status).toBe(201);
			return res.body as { id: number; key: string; version: number };
		},
		createSubtask: (
			parentKey: string,
			body: object = { title: "Subtask" },
		): Promise<request.Response> =>
			h.post(`/work-items/${parentKey}/subtasks`, body),
		async subtask(parentKey: string, title = "Subtask"): Promise<Item> {
			const res = await h.createSubtask(parentKey, { title });
			expect(res.body).toMatchObject({ title });
			expect(res.status).toBe(201);
			return res.body as Item;
		},
		async listSubtasks(parentKey: string): Promise<Item[]> {
			const res = await h.get(`/work-items/${parentKey}/subtasks`);
			expect(res.status).toBe(200);
			return res.body.subtasks as Item[];
		},
		async item(key: string): Promise<Item> {
			const res = await h.get(`/work-items/${key}`);
			expect(res.status).toBe(200);
			return res.body as Item;
		},
		async statusId(slot: string): Promise<number> {
			const [row] = await q(
				`SELECT id FROM tracker_vocabularies
				 WHERE workspace_id = $1 AND kind = 'status' AND slot = $2`,
				[h.fx.workspaceId, slot],
			);
			return row.id as number;
		},
		/** Stores a status directly, without a route's rules. */
		async setSlot(id: number, slot: string): Promise<void> {
			await q("UPDATE cards SET status_id = $2 WHERE id = $1", [
				id,
				await h.statusId(slot),
			]);
		},
		async stored(id: number): Promise<StoredCard> {
			return (await q("SELECT * FROM cards WHERE id = $1", [id]))[0];
		},
		/** Everything stored in the workspace that a refused change must keep. */
		snapshot: async () => ({
			cards: await q(
				"SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id",
				[h.fx.workspaceId],
			),
			columns: await q(
				"SELECT * FROM columns WHERE workspace_id = $1 ORDER BY id",
				[h.fx.workspaceId],
			),
			events: await q(
				"SELECT id FROM card_events WHERE workspace_id = $1 ORDER BY id",
				[h.fx.workspaceId],
			),
		}),
		events: (id: number) =>
			q(
				`SELECT event_type, actor_id, payload FROM card_events
				 WHERE card_id = $1 ORDER BY id`,
				[id],
			),
	};
	return h;
}

type AncestorRef = { id: number; key: string; title: string; type: string };

/** Checks of the suites that reopen completed ancestors. */
export function createReopeningChecks(
	h: ReturnType<typeof createSubtaskHarness>,
	mockPublishEvent: Mock,
) {
	const versionOf = async (id: number) => (await h.stored(id)).version;
	const refs = async (
		...items: { id: number }[]
	): Promise<{ id: number; version: number }[]> =>
		Promise.all(
			items.map(async ({ id }) => ({ id, version: await versionOf(id) })),
		);
	const slotOf = async (id: number) =>
		(
			await q(
				`SELECT st.slot FROM cards AS c
			 JOIN tracker_vocabularies AS st ON st.id = c.status_id WHERE c.id = $1`,
				[id],
			)
		)[0].slot as string;
	/** Expects the list of ancestors, with nothing stored or published. */
	async function asks(
		send: () => Promise<request.Response>,
		expected: AncestorRef[],
	) {
		const before = await h.snapshot();
		mockPublishEvent.mockClear();
		const res = await send();
		expect(res.body).toEqual({
			error: "This change also reopens completed work. Confirm it first.",
			code: "completed_ancestors",
			ancestors: await Promise.all(
				expected.map(async (a) => ({ ...a, version: await versionOf(a.id) })),
			),
		});
		expect(res.status).toBe(409);
		expect(await h.snapshot()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	}

	/** Expects this answer, with nothing stored or published. */
	async function keeps(
		send: () => Promise<request.Response>,
		status: number,
		body: object,
	) {
		const before = await h.snapshot();
		mockPublishEvent.mockClear();
		const res = await send();
		expect(res.body).toMatchObject(body);
		expect(res.status).toBe(status);
		expect(await h.snapshot()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	}
	return { asks, keeps, refs, slotOf, versionOf };
}
