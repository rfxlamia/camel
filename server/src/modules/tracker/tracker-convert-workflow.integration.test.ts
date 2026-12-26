// #472 (R1) with #556: in a project that owns its columns, a conversion reads
// and writes only that workflow.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-convert-workflow.integration.test.ts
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
import { insertProjectColumns } from "../../lib/project-workflow.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3150; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);

let inbox = 0;
let working = 0;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
	// Earlier than the project's columns, so a read of the wrong workflow shows.
	await h.insertColumn("Workspace doing", { position: 500 });
	[inbox, working] = await insertProjectColumns(h.fx.workspaceId, h.project, [
		{ title: "Inbox", role: "backlog" },
		{ title: "Working" },
	]);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

type Ref = { key: string; version: number };

async function convert(item: Ref, body: object) {
	const send = (more: object) =>
		h.post(`/work-items/${item.key}/convert`, {
			version: item.version,
			...body,
			...more,
		});
	const asked = await send({});
	expect(asked.body).toMatchObject({ code: "conversion" });
	const res = await send({ confirm: asked.body.conversion.token });
	expect(res.body).toMatchObject({ converted: { key: item.key } });
}

const move = (id: number, columnId: number) =>
	q("UPDATE cards SET column_id = $2 WHERE id = $1", [id, columnId]);

const epicIn = async (slot: string) => {
	const epic = await h.epic();
	await h.setSlot(epic.id, slot);
	const [row] = await q("SELECT version FROM cards WHERE id = $1", [epic.id]);
	return { ...epic, version: row.version as number };
};

describe.skipIf(!process.env.RUN_INTEGRATION)("own project workflow", () => {
	it("puts the Task of an Epic in the project's column of its status", async () => {
		const epic = await epicIn("in_progress");
		const one: Item = await h.task("One", {
			projectId: h.project,
			epicId: epic.id,
		});
		await convert(epic, { to: "task", children: "subtasks" });
		expect(await h.stored(epic.id)).toMatchObject({
			item_type: "task",
			column_id: working,
		});
		expect(await h.stored(one.id)).toMatchObject({
			item_type: "subtask",
			column_id: inbox,
		});
	});

	it("falls back to the project's Backlog", async () => {
		const epic = await epicIn("todo");
		await convert(epic, { to: "task" });
		expect((await h.stored(epic.id)).column_id).toBe(inbox);
	});

	it("refuses an Epic when the project has no Backlog", async () => {
		const epic = await epicIn("todo");
		await q("UPDATE columns SET status_role = 'in_progress' WHERE id = $1", [
			inbox,
		]);
		const res = await h.post(`/work-items/${epic.key}/convert`, {
			version: epic.version,
			to: "task",
		});
		expect(res.body).toMatchObject({ code: "status_column_unmappable" });
		expect(res.status).toBe(409);
		expect((await h.stored(epic.id)).item_type).toBe("epic");
	});

	it("keeps the columns when a Task becomes an Epic", async () => {
		const task = await h.task("Big");
		const sub = await h.subtask(task.key, "Part");
		await move(sub.id, working);
		await convert(await h.item(task.key), { to: "epic" });
		expect(await h.stored(task.id)).toMatchObject({
			item_type: "epic",
			column_id: null,
		});
		expect(await h.stored(sub.id)).toMatchObject({
			item_type: "task",
			column_id: working,
		});
	});

	it("keeps the column from Task to Subtask and back", async () => {
		const parent = await h.task("Parent");
		const child = await h.task("Child");
		await move(child.id, working);
		await convert(await h.item(child.key), {
			to: "subtask",
			parentId: parent.id,
		});
		expect(await h.stored(child.id)).toMatchObject({
			item_type: "subtask",
			parent_id: parent.id,
			column_id: working,
		});
		await convert(await h.item(child.key), { to: "task" });
		expect(await h.stored(child.id)).toMatchObject({
			item_type: "task",
			project_id: h.project,
			column_id: working,
		});
	});
});
