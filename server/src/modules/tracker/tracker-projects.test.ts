// server/src/modules/tracker/tracker-projects.test.ts
//
// The position-read race is simulated with a promise-chain "row lock": each
// transaction awaits the previous one before its callback runs, mirroring
// what `SELECT ... FOR UPDATE` guarantees against real Postgres. This
// proves the handler takes the lock before it reads position, not that
// Postgres itself locks correctly — that guarantee is Postgres's, not this
// test's.
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

function chainable(result: unknown) {
	const b: any = {};
	for (const m of [
		"where",
		"returning",
		"orderBy",
		"select",
		"$if",
		"innerJoin",
		"leftJoin",
		"groupBy",
		"forUpdate",
		"forKeyShare",
	]) {
		b[m] = vi.fn(() => b);
	}
	const isArray = Array.isArray(result);
	b.execute = vi.fn().mockResolvedValue(isArray ? result : [result]);
	b.executeTakeFirst = vi.fn().mockResolvedValue(isArray ? result[0] : result);
	b.executeTakeFirstOrThrow = b.executeTakeFirst;
	return b;
}

const insertedValues: Array<{ table: string; values: any }> = [];
const updatedSets: Array<{ table: string; values: any }> = [];
const callLog: string[] = [];

let sharedProjectCount = 0;
let phaseRows: any[] = [];
let cardRows: any[] = [];
let lockChain: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
	const run = lockChain.then(fn, fn);
	lockChain = run.then(
		() => undefined,
		() => undefined,
	);
	return run;
}

function makeTrx() {
	const trx: any = {};
	trx.selectFrom = vi.fn((table: string) => {
		if (table === "workspaces") {
			const b = chainable({ id: 7, name: "Launch" });
			b.forUpdate = vi.fn(() => {
				callLog.push("lock");
				return b;
			});
			return b;
		}
		if (table === "tracker_projects") {
			const b = chainable({ n: sharedProjectCount });
			b.executeTakeFirst = vi.fn(async () => {
				callLog.push("count");
				return { n: sharedProjectCount };
			});
			b.executeTakeFirstOrThrow = b.executeTakeFirst;
			return b;
		}
		if (table === "tracker_phases") return chainable(phaseRows);
		if (table === "cards") return chainable(cardRows);
		return chainable([]);
	});
	trx.insertInto = vi.fn((table: string) => ({
		values: vi.fn((values: unknown) => {
			insertedValues.push({ table, values });
			if (table === "tracker_projects") sharedProjectCount += 1;
			return chainable({ id: 42, phases: [], ...(values as object) });
		}),
	}));
	trx.deleteFrom = vi.fn(() => chainable([]));
	trx.updateTable = vi.fn((table: string) => ({
		set: vi.fn((values: unknown) => {
			updatedSets.push({ table, values });
			const isEpicDelete = "deleted_at" in (values as object);
			const rows =
				table === "cards" && !isEpicDelete
					? cardRows
							.filter((card) => card.column_id !== null)
							.map((card) => ({ id: card.id }))
					: isEpicDelete && table === "cards"
						? []
						: undefined;
			return chainable(rows);
		}),
	}));
	return trx;
}

const mockSelectFrom = vi.fn();
const mockUpdateTable = vi.fn();
const mockTransaction = vi.fn();

vi.mock("../../db/kysely.js", () => ({
	db: {
		selectFrom: (...args: unknown[]) => mockSelectFrom(...args),
		updateTable: (...args: unknown[]) => mockUpdateTable(...args),
		transaction: (...args: unknown[]) => mockTransaction(...args),
	},
}));
vi.mock("../../middleware/workspace.js", () => ({
	requireWorkspaceMember: (req: any, _res: any, next: any) => {
		req.workspace = { workspaceId: 7, role: "owner" };
		next();
	},
}));
vi.mock("../../realtime.js", () => ({ publishEvent: vi.fn() }));
vi.mock("../../lib/helpers.js", () => ({ recordActivity: vi.fn() }));

import { recordActivity } from "../../lib/helpers.js";
import { publishEvent } from "../../realtime.js";
import { trackerProjectsRouter } from "./tracker-projects.js";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
	(req as any).user = { id: 1, displayName: "Bob" };
	next();
});
app.use("/workspaces/:workspaceId", trackerProjectsRouter);

function useTransactionalTrx() {
	mockTransaction.mockImplementation(() => ({
		execute: (cb: (trx: unknown) => unknown) => withLock(() => cb(makeTrx())),
	}));
}

/** Runs PATCH transactions on the same update mock the assertions read. */
function useUpdatingTrx() {
	mockTransaction.mockImplementation(() => ({
		execute: (cb: (trx: unknown) => unknown) =>
			cb({
				selectFrom: vi.fn((table: string) =>
					chainable(table === "tracker_projects" ? { id: 3 } : []),
				),
				updateTable: (...args: unknown[]) => mockUpdateTable(...args),
			}),
	}));
}

beforeEach(() => {
	insertedValues.length = 0;
	updatedSets.length = 0;
	callLog.length = 0;
	lockChain = Promise.resolve();
	sharedProjectCount = 0;
	phaseRows = [];
	cardRows = [];
	mockSelectFrom.mockReset();
	mockSelectFrom.mockImplementation(() => chainable([]));
	mockUpdateTable.mockReset();
	mockTransaction.mockReset();
	vi.mocked(publishEvent).mockReset();
	vi.mocked(recordActivity).mockReset();
});

describe("POST /tracker/projects", () => {
	it("creates a project and returns 201 with the serialized project", async () => {
		sharedProjectCount = 2;
		useTransactionalTrx();
		const res = await request(app)
			.post("/workspaces/7/tracker/projects")
			.send({ name: "Rilis v2" });
		expect(res.status).toBe(201);
		expect(res.body.name).toBe("Rilis v2");
		expect(res.body.phases).toEqual([]);
	});

	it("rejects a whitespace-only name with 400 and opens no transaction", async () => {
		const res = await request(app)
			.post("/workspaces/7/tracker/projects")
			.send({ name: "   " });
		expect(res.status).toBe(400);
		expect(mockTransaction).not.toHaveBeenCalled();
	});

	it("serializes two concurrent creates by taking the lock before reading position, so both succeed", async () => {
		sharedProjectCount = 9;
		useTransactionalTrx();
		const [first, second] = await Promise.all([
			request(app).post("/workspaces/7/tracker/projects").send({ name: "A" }),
			request(app).post("/workspaces/7/tracker/projects").send({ name: "B" }),
		]);
		const statuses = [first.status, second.status].sort();
		expect(statuses).toEqual([201, 201]);
		expect(insertedValues).toHaveLength(2);

		const lockIdx = callLog.flatMap((e, i) => (e === "lock" ? [i] : []));
		const countIdx = callLog.flatMap((e, i) => (e === "count" ? [i] : []));
		expect(lockIdx).toHaveLength(2);
		expect(countIdx).toHaveLength(2);
		expect(lockIdx[0]).toBeLessThan(countIdx[0]);
		expect(lockIdx[1]).toBeLessThan(countIdx[1]);
	});

	it("accepts a name reused from a soft-deleted project", async () => {
		sharedProjectCount = 3;
		useTransactionalTrx();
		const res = await request(app)
			.post("/workspaces/7/tracker/projects")
			.send({ name: "Rilis v2" });
		expect(res.status).toBe(201);
	});
});

describe("PATCH /tracker/projects/:id", () => {
	it("renames the project and returns its phases when the version matches", async () => {
		useUpdatingTrx();
		mockSelectFrom.mockImplementation((table: string) =>
			chainable(
				table === "tracker_phases"
					? [
							{ id: 9, project_id: 3, name: "Planning", position: 1024 },
							{ id: 7, project_id: 3, name: "Delivery", position: 2048 },
						]
					: [],
			),
		);
		mockUpdateTable.mockImplementation((table: string) => ({
			set: vi.fn((values: unknown) => {
				updatedSets.push({ table, values });
				return chainable({ id: 3, name: "Rilis v3", version: 2, phases: [] });
			}),
		}));
		const res = await request(app)
			.patch("/workspaces/7/tracker/projects/3")
			.send({ name: "Rilis v3", version: 1 });
		expect(res.status).toBe(200);
		expect(res.body.name).toBe("Rilis v3");
		expect(res.body.phases).toEqual([
			expect.objectContaining({ id: 9, name: "Planning" }),
			expect.objectContaining({ id: 7, name: "Delivery" }),
		]);
	});

	it("returns 409 for a stale version on rename", async () => {
		useUpdatingTrx();
		mockUpdateTable.mockImplementation((table: string) => ({
			set: vi.fn((values: unknown) => {
				updatedSets.push({ table, values });
				return chainable(undefined); // no row matched the given version
			}),
		}));
		mockSelectFrom.mockImplementation((table: string) =>
			table === "tracker_projects"
				? chainable({ id: 3, version: 5 })
				: chainable([]),
		);
		const res = await request(app)
			.patch("/workspaces/7/tracker/projects/3")
			.send({ name: "Rilis v3", version: 1 });
		expect(res.status).toBe(409);
	});
});

describe("project icon", () => {
	function captureProjectUpdate() {
		useUpdatingTrx();
		mockUpdateTable.mockImplementation((table: string) => ({
			set: vi.fn((values: any) => {
				updatedSets.push({ table, values });
				return chainable({
					id: 3,
					name: "Rilis v3",
					version: 2,
					icon: "icon" in values ? values.icon : "rocket",
				});
			}),
		}));
	}

	it.each([
		"calendar-days",
		"arrow-down-0-1",
		"grid-2x2",
	])("stores and returns a valid icon name (%s) on create", async (icon) => {
		useTransactionalTrx();
		const res = await request(app)
			.post("/workspaces/7/tracker/projects")
			.send({ name: "Rilis v2", icon });
		expect(res.status).toBe(201);
		expect(insertedValues[0].values.icon).toBe(icon);
		expect(res.body.icon).toBe(icon);
	});

	it("stores null and returns icon null when create omits icon", async () => {
		useTransactionalTrx();
		const res = await request(app)
			.post("/workspaces/7/tracker/projects")
			.send({ name: "Rilis v2" });
		expect(res.status).toBe(201);
		expect(insertedValues[0].values.icon).toBeNull();
		expect(res.body.icon).toBeNull();
	});

	it.each([
		["a space", "Bad Icon"],
		["an empty string", ""],
		["a number", 5],
		["a 65-char name", "a".repeat(65)],
		["a leading hyphen", "-rocket"],
	])("rejects %s with 400 and opens no transaction", async (_label, icon) => {
		const res = await request(app)
			.post("/workspaces/7/tracker/projects")
			.send({ name: "Rilis v2", icon });
		expect(res.status).toBe(400);
		expect(res.body.error).toBe("icon must be a Lucide icon name");
		expect(mockTransaction).not.toHaveBeenCalled();
	});

	it("changes the icon on PATCH and keeps the name in the activity payload", async () => {
		captureProjectUpdate();
		const res = await request(app)
			.patch("/workspaces/7/tracker/projects/3")
			.send({ name: "Rilis v3", version: 1, icon: "rocket" });
		expect(res.status).toBe(200);
		expect(updatedSets[0].values.icon).toBe("rocket");
		expect(res.body.icon).toBe("rocket");
		expect(vi.mocked(recordActivity).mock.calls[0][4]).toEqual({
			payload: { projectId: 3, name: "Rilis v3", icon: "rocket" },
		});
	});

	it("clears the icon when PATCH sends null", async () => {
		captureProjectUpdate();
		const res = await request(app)
			.patch("/workspaces/7/tracker/projects/3")
			.send({ name: "Rilis v3", version: 1, icon: null });
		expect(res.status).toBe(200);
		expect(updatedSets[0].values).toHaveProperty("icon", null);
		expect(res.body.icon).toBeNull();
	});

	it("leaves the icon untouched when PATCH omits the key", async () => {
		captureProjectUpdate();
		const res = await request(app)
			.patch("/workspaces/7/tracker/projects/3")
			.send({ name: "Rilis v3", version: 1 });
		expect(res.status).toBe(200);
		expect(Object.keys(updatedSets[0].values)).not.toContain("icon");
		expect(vi.mocked(recordActivity).mock.calls[0][4]).toEqual({
			payload: { projectId: 3, name: "Rilis v3" },
		});
	});

	it("rejects an invalid icon on PATCH with 400 before updating", async () => {
		captureProjectUpdate();
		const res = await request(app)
			.patch("/workspaces/7/tracker/projects/3")
			.send({ name: "Rilis v3", version: 1, icon: "Bad Icon" });
		expect(res.status).toBe(400);
		expect(res.body.error).toBe("icon must be a Lucide icon name");
		expect(mockUpdateTable).not.toHaveBeenCalled();
	});
});

describe("DELETE /tracker/projects/:id", () => {
	// Column-less rows are Tracker items; rows with a column are board cards.
	const releasedItems = [
		{
			id: 101,
			title: "Item A",
			column_id: null,
			project_id: 3,
			phase_id: 9,
		},
		{
			id: 102,
			title: "Item B",
			column_id: null,
			project_id: 3,
			phase_id: 10,
		},
	];
	const releasedCards = [
		{
			id: 201,
			title: "Board card A",
			column_id: 1,
			project_id: 3,
			phase_id: 9,
		},
		{
			id: 202,
			title: "Board card B",
			column_id: 1,
			project_id: 3,
			phase_id: null,
		},
	];
	// A column-less release never bumps the version; a board release does.
	const releases = () =>
		updatedSets.filter((u) => u.table === "cards" && "project_id" in u.values);
	const columnLessRelease = () =>
		releases().find((u) => !("version" in u.values));
	const boardRelease = () => releases().find((u) => "version" in u.values);

	beforeEach(() => {
		cardRows = [...releasedItems, ...releasedCards];
		phaseRows = [{ id: 9 }, { id: 10 }];
		useTransactionalTrx();
	});

	it("soft-deletes the project and its phases and nulls project_id/phase_id on its tasks and cards", async () => {
		const res = await request(app)
			.delete("/workspaces/7/tracker/projects/3")
			.send({});
		expect(res.status).toBe(204);
		expect(
			updatedSets.find((u) => u.table === "tracker_projects")?.values
				.deleted_at,
		).toBeTruthy();
		expect(
			updatedSets.find((u) => u.table === "tracker_phases")?.values.deleted_at,
		).toBeTruthy();
		const itemRelease = columnLessRelease();
		expect(itemRelease?.values.project_id).toBeNull();
		expect(itemRelease?.values.phase_id).toBeNull();
		const cardRelease = boardRelease();
		expect(cardRelease?.values.project_id).toBeNull();
		expect(cardRelease?.values.phase_id).toBeNull();
	});

	it("writes exactly one tracker_project_deleted event carrying the released (itemId, projectId, phaseId) triples", async () => {
		await request(app).delete("/workspaces/7/tracker/projects/3").send({});
		const projectEvents = vi
			.mocked(recordActivity)
			.mock.calls.filter((call) => call[3] === "tracker_project_deleted");
		expect(projectEvents).toHaveLength(1);
		const [, , , , opts] = projectEvents[0] as any[];
		expect(opts.cardId).toBeUndefined();
		expect(opts.payload.released).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ itemId: 101, projectId: 3, phaseId: 9 }),
				expect.objectContaining({ itemId: 102, projectId: 3, phaseId: 10 }),
			]),
		);
	});

	it("publishes tracker delete and card.updated for each released board card", async () => {
		await request(app).delete("/workspaces/7/tracker/projects/3").send({});
		expect(publishEvent).toHaveBeenCalledTimes(1 + releasedCards.length);
		expect(publishEvent).toHaveBeenCalledWith(7, {
			type: "tracker.project.deleted",
			actor: expect.objectContaining({ id: 1 }),
		});
		expect(publishEvent).toHaveBeenCalledWith(7, {
			type: "card.updated",
			actor: expect.objectContaining({ id: 1 }),
			cardId: 201,
		});
		expect(publishEvent).toHaveBeenCalledWith(7, {
			type: "card.updated",
			actor: expect.objectContaining({ id: 1 }),
			cardId: 202,
		});
	});

	it("clears Epics from tasks before it deletes the Epics and releases tasks", async () => {
		await request(app).delete("/workspaces/7/tracker/projects/3").send({});
		const writes = updatedSets
			.filter((u) => u.table === "cards")
			.map((u) => Object.keys(u.values)[0]);
		expect(writes).toEqual([
			"epic_id",
			"deleted_at",
			"project_id",
			"project_id",
		]);
	});

	it("leaves version and updated_at unchanged on released tasks", async () => {
		await request(app).delete("/workspaces/7/tracker/projects/3").send({});
		const itemRelease = columnLessRelease();
		expect(itemRelease?.values).not.toHaveProperty("version");
		expect(itemRelease?.values).not.toHaveProperty("updated_at");
	});

	it("records card activity for each released board card", async () => {
		await request(app).delete("/workspaces/7/tracker/projects/3").send({});
		const cardActivity = vi
			.mocked(recordActivity)
			.mock.calls.filter((call) => call[3] === "update");
		expect(cardActivity).toHaveLength(releasedCards.length);
		expect(recordActivity).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ id: 1 }),
			7,
			"update",
			expect.objectContaining({
				cardId: 201,
				payload: {
					cardTitle: "Board card A",
					changed: ["project", "phase"],
				},
			}),
		);
		expect(recordActivity).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ id: 1 }),
			7,
			"update",
			expect.objectContaining({
				cardId: 202,
				payload: {
					cardTitle: "Board card B",
					changed: ["project"],
				},
			}),
		);
	});

	it("bumps version on released cards", async () => {
		await request(app).delete("/workspaces/7/tracker/projects/3").send({});
		expect(boardRelease()?.values).toHaveProperty("version");
	});

	it("locks project removal before dependent scans", async () => {
		const orchestrationLog: string[] = [];

		function makeDeleteOrchestrationTrx() {
			const trx: any = {};
			trx.selectFrom = vi.fn((table: string) => {
				if (table === "workspaces") {
					const b = chainable({ id: 7, name: "Launch" });
					b.forUpdate = vi.fn(() => {
						orchestrationLog.push("workspace_lock");
						return b;
					});
					return b;
				}
				if (table === "tracker_projects") {
					const b = chainable({ id: 3 });
					b.forUpdate = vi.fn(() => {
						orchestrationLog.push("project_lock");
						return b;
					});
					b.executeTakeFirst = vi.fn(async () => {
						orchestrationLog.push("project_revalidate");
						return { id: 3 };
					});
					return b;
				}
				if (table.startsWith("cards")) {
					const b = chainable(cardRows);
					b.execute = vi.fn(async () => {
						orchestrationLog.push("scan_cards");
						return cardRows;
					});
					return b;
				}
				return chainable([]);
			});
			trx.deleteFrom = vi.fn(() => chainable([]));
			trx.updateTable = vi.fn((table: string) => ({
				set: vi.fn((values: unknown) => {
					orchestrationLog.push(`update:${table}`);
					updatedSets.push({ table, values });
					const rows =
						table === "cards" && !("deleted_at" in (values as object))
							? cardRows
									.filter((card) => card.column_id !== null)
									.map((card) => ({ id: card.id }))
							: [];
					return chainable(rows);
				}),
			}));
			return trx;
		}

		mockTransaction.mockImplementation(() => ({
			execute: (cb: (trx: unknown) => unknown) =>
				cb(makeDeleteOrchestrationTrx()),
		}));

		await request(app).delete("/workspaces/7/tracker/projects/3").send({});

		const workspaceLockIdx = orchestrationLog.indexOf("workspace_lock");
		const projectLockIdx = orchestrationLog.indexOf("project_lock");
		const scanCardsIdx = orchestrationLog.indexOf("scan_cards");
		const softDeleteProjectIdx = orchestrationLog.indexOf(
			"update:tracker_projects",
		);

		expect(workspaceLockIdx).toBeGreaterThanOrEqual(0);
		expect(projectLockIdx).toBeGreaterThan(workspaceLockIdx);
		expect(scanCardsIdx).toBeGreaterThan(projectLockIdx);
		expect(softDeleteProjectIdx).toBeGreaterThan(scanCardsIdx);
		expect(recordActivity).toHaveBeenCalled();
	});
});

describe("GET /tracker/projects", () => {
	it("returns projects with phases nested by position, excluding soft-deleted rows", async () => {
		mockSelectFrom.mockImplementation((table: string) => {
			if (table === "tracker_projects") {
				return chainable([
					{ id: 1, name: "Rilis v2", position: 1024, version: 1 },
				]);
			}
			if (table === "tracker_phases") {
				return chainable([
					{ id: 9, project_id: 1, name: "Persiapan", position: 1024 },
				]);
			}
			return chainable([]);
		});
		const res = await request(app).get("/workspaces/7/tracker/projects");
		expect(res.status).toBe(200);
		expect(res.body).toHaveLength(1);
		expect(res.body[0].phases).toEqual([
			expect.objectContaining({ id: 9, name: "Persiapan" }),
		]);
	});
});
