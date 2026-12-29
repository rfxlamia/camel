// server/src/modules/tracker/tracker-epic-reopening.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-reopening.integration.test.ts
// Creating a Task in or linking one to a Done Epic asks first (#476).
import "dotenv/config";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import request from "supertest";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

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
	LocalAttachmentStorage,
	setAttachmentStorageForTests,
} from "../../lib/attachment-storage.js";
import {
	createReopeningChecks,
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2580; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const { asks, keeps, refs, slotOf, versionOf } = createReopeningChecks(
	h,
	mockPublishEvent,
);
const PNG_1X1 = Buffer.from(
	"89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc000000301010018dd8db40000000049454e44ae426082",
	"hex",
);
const CREATE_ROUTES = ["/cards", "/work-items"];

let done: number;
let epic: { id: number; key: string; version: number };
let storage: string;

const theEpic = () => [
	{ id: epic.id, key: epic.key, title: "Checkout", type: "epic" },
];
const inEpic = (extra: object = {}) => ({
	title: "Late",
	projectId: h.project,
	epicId: epic.id,
	...extra,
});
const lastKey = async () =>
	(
		await q(
			"SELECT max(key_number)::int AS n FROM cards WHERE workspace_id = $1",
			[h.fx.workspaceId],
		)
	)[0].n as number;
/** Links through the route of a Board card or of an unplaced Task. */
const link = (item: Item, extra: object = {}) =>
	item.columnId == null
		? h.patch(`/work-items/${item.key}`, { epicId: epic.id, ...extra })
		: h.patch(`/cards/${item.id}`, { epicId: epic.id, ...extra });
const createWithFile = (metadata: object) =>
	request(h.app)
		.post(h.at("/cards"))
		.field("metadata", JSON.stringify(metadata))
		.attach("thumbnail", PNG_1X1, "thumbnail.png")
		.attach("original", PNG_1X1, "original.png");
const send = async (test: request.Test) => test;

describe.skipIf(!process.env.RUN_INTEGRATION)("Done Epic reopening", () => {
	beforeEach(async () => {
		await h.reset();
		done = await h.insertColumn("Done", {
			role: "todo",
			isDone: true,
			position: 3000,
		});
		epic = await h.epic();
		await h.setSlot(epic.id, "done");
		storage = await mkdtemp(path.join(tmpdir(), "epic-reopening-"));
		setAttachmentStorageForTests(new LocalAttachmentStorage(storage));
		mockPublishEvent.mockClear();
	});

	afterEach(async () => {
		setAttachmentStorageForTests(null);
		await rm(storage, { recursive: true, force: true });
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe.each(CREATE_ROUTES)("creating a Task through POST %s", (url) => {
		it("asks, uses no key, and reopens the Epic when confirmed", async () => {
			await q(
				"UPDATE cards SET completed_on = '2026-12-01', completion_reason = 'Later' WHERE id = $1",
				[epic.id],
			);
			await asks(() => h.post(url, inEpic()), theEpic());
			const key = await lastKey();
			const version = await versionOf(epic.id);
			const events = (await h.events(epic.id)).length;
			const res = await h.post(
				url,
				inEpic({ reopenAncestors: await refs(epic) }),
			);
			expect(res.status).toBe(201);
			expect(res.body.key).toBe(`CW-${key + 1}`);
			expect(await h.stored(res.body.id)).toMatchObject({ epic_id: epic.id });
			expect(await slotOf(epic.id)).toBe("in_progress");
			expect(await versionOf(epic.id)).toBe(version + 1);
			expect(await h.events(epic.id)).toHaveLength(events + 1);
			expect(mockPublishEvent.mock.calls.map(([, e]) => e.type)).toEqual([
				"tracker.project.updated",
				"card.created",
			]);
			expect(
				(
					await q(
						"SELECT completed_on, completion_reason FROM cards WHERE id = $1",
						[epic.id],
					)
				)[0],
			).toEqual({ completed_on: null, completion_reason: null });
			expect((await h.events(epic.id)).at(-1)?.payload).toMatchObject({
				from: "done",
				to: "in_progress",
				reopened: true,
			});
		});

		it("asks again for a stale confirmation", async () => {
			await asks(
				() =>
					h.post(
						url,
						inEpic({ reopenAncestors: [{ id: epic.id, version: 9 }] }),
					),
				theEpic(),
			);
		});

		it("reports field errors and a full Backlog before asking", async () => {
			const reopenAncestors = await refs(epic);
			const foreign = await h.insertProject("Other");
			for (const body of [
				inEpic({ projectId: foreign }),
				inEpic({ epicId: 1.5 }),
				inEpic({ epicId: 2_147_483_648 }),
				inEpic({ projectId: undefined }),
				inEpic({ labelIds: ["x"] }),
			]) {
				await keeps(() => h.post(url, body), 400, {});
				await keeps(() => h.post(url, { ...body, reopenAncestors }), 400, {});
			}
			await keeps(() => h.post(url, inEpic({ reopenAncestors: [] })), 400, {
				error: "reopenAncestors must list one or two items as { id, version }",
			});
			await h.task("Filler");
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [
				h.fx.columnId,
			]);
			await keeps(() => h.post(url, inEpic({ reopenAncestors })), 409, {
				error: "WIP limit reached for Backlog",
			});
		});

		it("never answers 500 next to other writers of the Epic", async () => {
			const reopenAncestors = await refs(epic);
			const results = await Promise.all([
				h.post(url, inEpic({ reopenAncestors })),
				h.post(url, inEpic({ reopenAncestors })),
				h.post(url, inEpic()),
			]);
			for (const res of results) expect([201, 409]).toContain(res.status);
			expect(results[0].status + results[1].status).toBeLessThan(818);
			expect(await slotOf(epic.id)).toBe("in_progress");

			await q("UPDATE cards SET status_id = $2 WHERE epic_id = $1", [
				epic.id,
				await h.statusId("done"),
			]);
			await h.setSlot(epic.id, "done");
			const again = await refs(epic);
			const [created, deleted] = await Promise.all([
				h.post(url, inEpic({ reopenAncestors: again })),
				send(request(h.app).delete(h.at(`/tracker/projects/${h.project}`))),
			]);
			expect([201, 400]).toContain(created.status);
			expect(deleted.status).toBeLessThan(300);
		});
	});

	it("keeps the files of a confirmed create only", async () => {
		await asks(() => send(createWithFile(inEpic())), theEpic());
		await asks(
			() =>
				send(
					createWithFile(
						inEpic({ reopenAncestors: [{ id: epic.id, version: 9 }] }),
					),
				),
			theEpic(),
		);
		await keeps(
			() => send(createWithFile(inEpic({ reopenAncestors: "x" }))),
			400,
			{},
		);
		expect(await readdir(storage)).toEqual([]);
		const res = await createWithFile(
			inEpic({ reopenAncestors: await refs(epic) }),
		);
		expect(res.status).toBe(201);
		expect(res.body.attachments).toHaveLength(1);
		expect(await readdir(storage)).not.toEqual([]);
	});

	describe("linking a Task", () => {
		it("asks for an open one, on the Board and unplaced", async () => {
			for (const item of [await h.task(), await h.unplacedTask()]) {
				await h.setSlot(epic.id, "done");
				await asks(() => link(item), theEpic());
				const res = await link(item, { reopenAncestors: await refs(epic) });
				expect(res.status).toBe(200);
				expect(await h.stored(item.id)).toMatchObject({ epic_id: epic.id });
				expect(await slotOf(epic.id)).toBe("in_progress");
				await h.setSlot(item.id, "done");
			}
		});

		it("asks when an unplaced edit also opens it", async () => {
			const item = await h.unplacedTask();
			await h.setSlot(item.id, "done");
			const statusId = await h.statusId("todo");
			await asks(() => link(item, { statusId }), theEpic());
			const res = await link(item, {
				statusId,
				reopenAncestors: await refs(epic),
			});
			expect(res.status).toBe(200);
			expect(await slotOf(item.id)).toBe("todo");
		});

		it("asks for a canceled Task with an open Subtask only", async () => {
			const item = await h.task();
			const sub = await h.subtask(item.key);
			await h.setSlot(item.id, "canceled");
			await asks(() => link(item), theEpic());
			await expect(
				q("UPDATE cards SET epic_id = $2 WHERE id = $1", [item.id, epic.id]),
			).rejects.toMatchObject({ constraint: "cards_done_epic" });
			const confirmed = await link(item, {
				reopenAncestors: await refs(epic),
			});
			expect(confirmed.status).toBe(200);
			expect(await slotOf(item.id)).toBe("canceled");

			await h.patch(`/cards/${item.id}`, { epicId: null });
			await h.setSlot(sub.id, "done");
			await h.setSlot(epic.id, "done");
			expect((await link(item)).status).toBe(200);
			expect(await slotOf(epic.id)).toBe("done");
		});

		it("takes a finished one without a question", async () => {
			const item = await h.task();
			await h.setSlot(item.id, "done");
			const res = await link(item, { reopenAncestors: await refs(epic) });
			expect(res.status).toBe(200);
			expect(await slotOf(epic.id)).toBe("done");
		});

		it("leaves the Epic Done when the Task leaves it", async () => {
			const item = await h.unplacedTask();
			await h.setSlot(item.id, "done");
			await link(item);
			const res = await h.patch(`/work-items/${item.key}`, {
				epicId: null,
				statusId: await h.statusId("todo"),
				reopenAncestors: await refs(epic),
			});
			expect(res.status).toBe(200);
			expect(await slotOf(epic.id)).toBe("done");
		});

		it("and opening its Subtask never leave open work under Done", async () => {
			const item = await h.task();
			const sub = await h.subtask(item.key);
			await h.post(`/cards/${sub.id}/move`, { toColumnId: done, index: 0 });
			await h.setSlot(item.id, "canceled");
			const [linked, opened] = await Promise.all([
				link(item),
				h.post(`/cards/${sub.id}/move`, {
					toColumnId: h.fx.columnId,
					index: 0,
				}),
			]);
			expect([linked.status, opened.status].sort()).toEqual([200, 409]);
		});
	});

	describe("marking the Epic Done above a canceled Task", () => {
		let canceled: Item;
		let sub: Item;
		const markDone = async () =>
			h.patch(`/tracker/epics/${epic.id}`, {
				version: await versionOf(epic.id),
				state: "done",
			});
		beforeEach(async () => {
			await h.setSlot(epic.id, "in_progress");
			const finished = await h.task("Finished");
			await link(finished);
			await h.setSlot(finished.id, "done");
			canceled = await h.task("Canceled");
			sub = await h.subtask(canceled.key);
			await link(canceled);
			await h.setSlot(canceled.id, "canceled");
		});

		it("is refused while a Subtask is open there", async () => {
			const second = await h.subtask(canceled.key, "Second");
			const version = await versionOf(epic.id);
			const both = await markDone();
			expect([both.status, both.body]).toEqual([
				409,
				{
					error:
						"Finish or cancel the 2 open Subtasks under this Epic's canceled tasks first.",
					code: "epic_has_open_subtasks",
				},
			]);
			await h.setSlot(second.id, "canceled");
			const one = await markDone();
			expect(one.body.error).toBe(
				"Finish or cancel the 1 open Subtask under this Epic's canceled tasks first.",
			);
			expect(await slotOf(epic.id)).toBe("in_progress");
			expect(await versionOf(epic.id)).toBe(version);
		});

		it.each([
			"done",
			"canceled",
			"deleted",
		])("works once that Subtask is %s", async (end) => {
			if (end === "deleted")
				await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [sub.id]);
			else await h.setSlot(sub.id, end);
			expect((await markDone()).status).toBe(200);
			expect(await slotOf(epic.id)).toBe("done");
		});

		it("waits for a Subtask that is being opened", async () => {
			await h.setSlot(sub.id, "done");
			const res = await during(
				[
					[
						"UPDATE cards SET status_id = $2 WHERE id = $1",
						[sub.id, await h.statusId("todo")],
					],
				],
				markDone,
			);
			expect([res.status, res.body.code]).toEqual([
				409,
				"epic_has_open_subtasks",
			]);
			expect(await slotOf(epic.id)).toBe("in_progress");
		});
	});
});
