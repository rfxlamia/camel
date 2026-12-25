// #556: entries written before a conversion keep their source and history shape.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-convert-history.integration.test.ts
import { readFileSync } from "node:fs";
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
import { createSubtaskHarness, q } from "./subtask-harness.test-support.js";

const BASE = 3130; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

type Ref = { id: number; key: string };
type Entry = { type: string; move?: unknown };

async function convert(item: Ref, body: object) {
	const send = async (confirm?: string) =>
		h.post(`/work-items/${item.key}/convert`, {
			version: (await h.stored(item.id)).version,
			...body,
			confirm,
		});
	const preview = await send();
	const res = await send(preview.body.conversion.token);
	expect(res.body).toMatchObject({ converted: { key: item.key } });
}

/** One entry as the Board or the List writes it. */
async function entry(
	item: Ref,
	type: string,
	{ from, to }: { from?: number; to?: number } = {},
) {
	const [row] = await q(
		`INSERT INTO card_events
		 (workspace_id, card_id, event_type, from_column_id, to_column_id, payload)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		[
			h.fx.workspaceId,
			item.id,
			type,
			from ?? null,
			to ?? null,
			{ cardTitle: "Named" },
		],
	);
	return row.id as number;
}

/** What the workspace feed says each of these entries came from. */
async function sources(ids: number[]) {
	const res = await h.get("/activity/unified?limit=100");
	expect(res.status).toBe(200);
	return ids.map(
		(id) => res.body.events.find((e: { id: number }) => e.id === id)?.source,
	);
}

/** The names, and a move's columns, that the item history gives them. */
async function history(item: Ref, ids: number[]): Promise<Entry[]> {
	const res = await h.get(`/tracker/items/${item.key}/events`);
	expect(res.status).toBe(200);
	return ids.map((id) => {
		const e = res.body.events.find((x: { id: number }) => x.id === id);
		return e.payload?.field === "status"
			? { type: e.eventType, move: e.payload }
			: { type: e.eventType };
	});
}

const CREATED = { type: "tracker_item_created" };
const UPDATED = { type: "tracker_item_updated" };
const moved = (from: string, to: string) => ({
	...UPDATED,
	move: { field: "status", from, to },
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"entries written before a conversion",
	() => {
		/** A Task on the board with a creation and a move. */
		async function boardTask(title = "Board") {
			const doing = await h.insertColumn("Doing");
			const task = await h.task(title);
			const ids = [
				await entry(task, "create", { to: h.fx.columnId }),
				await entry(task, "move", { from: h.fx.columnId, to: doing }),
			];
			return { task, ids };
		}

		it("stay Board entries after the card leaves the board", async () => {
			const { task, ids } = await boardTask();
			const before = await history(task, ids);
			expect(before).toEqual([CREATED, moved("Todo", "Doing")]);
			await convert(task, { to: "epic" });
			expect(await sources(ids)).toEqual(["board", "board"]);
			// An Epic has no history of its own; the Task it becomes again does.
			await convert(task, { to: "task" });
			expect(await history(task, ids)).toEqual(before);
		});

		it("stay List entries after the card joins the board", async () => {
			const epic = await h.epic();
			const ids = [await entry(epic, "tracker_item_updated")];
			const task = await h.unplacedTask();
			const unplaced = [await entry(task, "create")];
			await convert(epic, { to: "task" });
			await convert(task, { to: "epic" });
			expect(await sources([...ids, ...unplaced])).toEqual([
				"tracker",
				"tracker",
			]);
			// The raw name of a column-less entry is what it read as before.
			await convert(task, { to: "task" });
			expect(await history(task, unplaced)).toEqual([{ type: "create" }]);
		});

		it("keep each era through two conversions", async () => {
			const epic = await h.epic();
			const listed = [await entry(epic, "tracker_item_updated")];
			await convert(epic, { to: "task" });
			const placed = [await entry(epic, "create", { to: h.fx.columnId })];
			await convert(epic, { to: "epic" });
			const again = [await entry(epic, "tracker_item_updated")];
			expect(await sources([...listed, ...placed, ...again])).toEqual([
				"tracker",
				"board",
				"tracker",
			]);
			await convert(epic, { to: "task" });
			expect(await history(epic, placed)).toEqual([CREATED]);

			const { task, ids } = await boardTask("Round");
			await convert(task, { to: "epic" });
			const between = [await entry(task, "tracker_item_updated")];
			await convert(task, { to: "task" });
			expect(await sources([...ids, ...between])).toEqual([
				"board",
				"board",
				"tracker",
			]);
			expect(await history(task, ids)).toEqual([
				CREATED,
				moved("Todo", "Doing"),
			]);
		});

		it("keep what they read after the card had left the board", async () => {
			const { task, ids } = await boardTask();
			await q("UPDATE cards SET column_id = NULL WHERE id = $1", [task.id]);
			const listed = await entry(task, "tracker_item_updated");
			expect(await sources([...ids, listed])).toEqual([
				"board",
				"board",
				"tracker",
			]);
			await convert(task, { to: "epic" });
			expect(await sources([...ids, listed])).toEqual([
				"board",
				"board",
				"tracker",
			]);
		});

		it("keep their source after a deletion, without the title", async () => {
			const { task, ids } = await boardTask("Secret");
			await convert(task, { to: "epic" });
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [task.id]);
			expect(await sources(ids)).toEqual(["board", "board"]);
			const res = await h.get("/activity/unified?limit=100");
			expect(JSON.stringify(res.body)).not.toMatch(/Secret|Named/);
		});

		it("leave the entries written afterwards to the new type", async () => {
			const epic = await h.epic();
			const last = await entry(epic, "create");
			await convert(epic, { to: "task" });
			const [own] = await q(
				"SELECT max(id) AS id FROM card_events WHERE card_id = $1",
				[epic.id],
			);
			const later = await entry(epic, "create", { to: h.fx.columnId });
			expect(await sources([last, own.id, later])).toEqual([
				"tracker",
				"board",
				"board",
			]);
			expect(await history(epic, [last, later])).toEqual([
				{ type: "create" },
				CREATED,
			]);
		});

		it("are recorded only when the type changes", async () => {
			const { task, ids } = await boardTask();
			await q("UPDATE cards SET title = 'Renamed' WHERE id = $1", [task.id]);
			await pool.query(
				readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8"),
			);
			expect(
				await q("SELECT * FROM card_conversions WHERE card_id = $1", [task.id]),
			).toEqual([]);
			expect(await sources(ids)).toEqual(["board", "board"]);
		});
	},
);
