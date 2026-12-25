import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/helpers.js", () => ({
	lookupMembership: vi.fn(),
	checkActorCanManage: (role: string) =>
		role === "member"
			? { allowed: false, status: 404, error: "Not found" }
			: { allowed: true },
}));
vi.mock("../../db/kysely.js", () => ({ db: {} }));
vi.mock("./capacity-store.js", () => ({
	addAvailability: vi.fn(),
	deleteAvailability: vi.fn(),
	setWeeklyMinutes: vi.fn(),
}));
vi.mock("./capacity-report.js", () => ({ getCapacityReport: vi.fn() }));
vi.mock("./assignment-preview.js", () => ({ getAssignmentMarks: vi.fn() }));

import { lookupMembership } from "../../lib/helpers.js";
import { getAssignmentMarks } from "./assignment-preview.js";
import { getCapacityReport } from "./capacity-report.js";
import { capacityRouter } from "./capacity-router.js";
import {
	addAvailability,
	deleteAvailability,
	setWeeklyMinutes,
} from "./capacity-store.js";

/** User 1 is the caller, user 2 a teammate, user 9 not a member. */
function membership(role: "owner" | "admin" | "member" | null) {
	vi.mocked(lookupMembership).mockImplementation(async (userId) =>
		userId === 1 ? role : userId === 2 ? "member" : null,
	);
}

function app() {
	const instance = express();
	instance.use(express.json());
	instance.use((req, _res, next) => {
		req.user = { id: 1, username: "alice" } as express.Request["user"];
		next();
	});
	instance.use("/workspaces/:workspaceId", capacityRouter);
	return instance;
}

const put = (userId: number, body: object) =>
	request(app())
		.put(`/workspaces/7/workload/members/${userId}/capacity`)
		.send(body);

describe("weekly hours routes", () => {
	beforeEach(() => {
		vi.mocked(lookupMembership).mockReset();
		vi.mocked(getCapacityReport).mockReset();
		vi.mocked(setWeeklyMinutes).mockReset();
	});

	it("lets any member read every member's capacity", async () => {
		membership("member");
		const report = {
			week: { from: "2026-12-07", to: "2026-12-13" },
			members: [],
		};
		vi.mocked(getCapacityReport).mockResolvedValue(report);
		const res = await request(app()).get("/workspaces/7/workload/capacity");
		expect(res.status).toBe(200);
		expect(res.body).toEqual(report);
		expect(getCapacityReport).toHaveBeenCalledWith({}, 7, { next: false });
	});

	it("reads this week by default and the next one on request", async () => {
		membership("member");
		for (const [query, next] of [
			["?week=this", false],
			["?week=next", true],
		] as const) {
			await request(app()).get(`/workspaces/7/workload/capacity${query}`);
			expect(getCapacityReport).toHaveBeenLastCalledWith({}, 7, { next });
		}
	});

	it.each([
		"?week=",
		"?week=last",
		"?week=this&week=next",
	])("rejects %s", async (query) => {
		membership("member");
		const res = await request(app()).get(
			`/workspaces/7/workload/capacity${query}`,
		);
		expect(res.status).toBe(400);
		expect(res.body.fieldErrors.week).toBe("week must be this or next");
		expect(getCapacityReport).not.toHaveBeenCalled();
	});

	it("hides the workspace from a non-member", async () => {
		membership(null);
		const read = await request(app()).get("/workspaces/7/workload/capacity");
		expect(read.status).toBe(404);
		expect((await put(2, { weeklyMinutes: 60 })).status).toBe(404);
		expect(setWeeklyMinutes).not.toHaveBeenCalled();
	});

	it.each(["owner", "admin"] as const)("lets an %s set hours", async (role) => {
		membership(role);
		const res = await put(2, { weeklyMinutes: 2400 });
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ userId: 2, weeklyMinutes: 2400 });
		expect(setWeeklyMinutes).toHaveBeenCalledWith({}, 7, 2, 2400);
	});

	it("clears with null and keeps 0 as a value", async () => {
		membership("owner");
		await put(2, { weeklyMinutes: null });
		await put(2, { weeklyMinutes: 0 });
		expect(vi.mocked(setWeeklyMinutes).mock.calls.map((c) => c[3])).toEqual([
			null,
			0,
		]);
	});

	it("refuses a member, for themself, a teammate or a stranger", async () => {
		membership("member");
		for (const userId of [1, 2, 9]) {
			const res = await put(userId, { weeklyMinutes: 60 });
			expect(res.status).toBe(403);
		}
		expect(setWeeklyMinutes).not.toHaveBeenCalled();
	});

	it("answers 404 for a target who is not a member", async () => {
		membership("owner");
		expect((await put(9, { weeklyMinutes: 60 })).status).toBe(404);
		expect(setWeeklyMinutes).not.toHaveBeenCalled();
	});

	it.each([
		{},
		{ weeklyMinutes: -1 },
		{ weeklyMinutes: 10081 },
		{ weeklyMinutes: 1.5 },
		{ weeklyMinutes: "40" },
	])("rejects %j", async (body) => {
		membership("owner");
		const res = await put(2, body);
		expect(res.status).toBe(400);
		expect(res.body.error).toEqual(expect.any(String));
		expect(setWeeklyMinutes).not.toHaveBeenCalled();
	});

	it("answers 404 when the member leaves during the write", async () => {
		membership("owner");
		vi.mocked(setWeeklyMinutes).mockRejectedValue({ code: "23503" });
		expect((await put(2, { weeklyMinutes: 60 })).status).toBe(404);
	});
});

describe("availability routes", () => {
	const base = "/workspaces/7/workload/members";
	const leave = {
		startDate: "2026-12-07",
		endDate: "2026-12-11",
		dailyMinutes: 0,
	};
	const add = (userId: number, body: object) =>
		request(app()).post(`${base}/${userId}/availability`).send(body);
	const remove = (userId: number, id: number | string) =>
		request(app()).delete(`${base}/${userId}/availability/${id}`);

	beforeEach(() => {
		vi.mocked(lookupMembership).mockReset();
		vi.mocked(addAvailability).mockReset().mockResolvedValue(5);
		vi.mocked(deleteAvailability).mockReset().mockResolvedValue(true);
	});

	it.each([
		"owner",
		"admin",
		"member",
	] as const)("lets an %s add and remove their own", async (role) => {
		membership(role);
		const added = await add(1, leave);
		expect(added.status).toBe(201);
		expect(added.body).toEqual({ id: 5, ...leave });
		expect(addAvailability).toHaveBeenCalledWith({}, 7, 1, leave);
		expect((await remove(1, 5)).status).toBe(204);
		expect(deleteAvailability).toHaveBeenCalledWith({}, 7, 1, 5);
	});

	it.each([
		"owner",
		"member",
	] as const)("refuses an %s writing another person's", async (role) => {
		membership(role);
		expect((await add(2, leave)).status).toBe(403);
		expect((await remove(2, 5)).status).toBe(403);
		expect(addAvailability).not.toHaveBeenCalled();
		expect(deleteAvailability).not.toHaveBeenCalled();
	});

	it("hides the workspace from a non-member", async () => {
		membership(null);
		expect((await add(1, leave)).status).toBe(404);
		expect((await remove(1, 5)).status).toBe(404);
	});

	it.each([
		{ ...leave, startDate: "2026-02-30" },
		{ ...leave, startDate: " 2026-12-07" },
		{ ...leave, endDate: "2026-12-06" },
		{ ...leave, endDate: "2027-12-08" },
		{ ...leave, dailyMinutes: 1441 },
		{ ...leave, dailyMinutes: -1 },
		{ startDate: "2026-12-07", endDate: "2026-12-11" },
	])("rejects %j", async (body) => {
		membership("member");
		const res = await add(1, body);
		expect(res.status).toBe(400);
		expect(addAvailability).not.toHaveBeenCalled();
	});

	it("accepts 366 days", async () => {
		membership("member");
		const res = await add(1, { ...leave, endDate: "2027-12-07" });
		expect(res.status).toBe(201);
	});

	it("answers 404 for no such exception and 400 for a huge id", async () => {
		membership("member");
		vi.mocked(deleteAvailability).mockResolvedValue(false);
		expect((await remove(1, 5)).status).toBe(404);
		expect((await remove(1, "99999999999")).status).toBe(400);
	});
});

describe("member ids beyond the database column", () => {
	it("are rejected, not sent to the database", async () => {
		membership("owner");
		const res = await request(app())
			.put("/workspaces/7/workload/members/99999999999/capacity")
			.send({ weeklyMinutes: 60 });
		expect(res.status).toBe(400);
		expect(res.body.fieldErrors).toHaveProperty("userId");
	});
});

describe("GET /workload/assignment-preview", () => {
	const get = (query: string) =>
		request(app()).get(`/workspaces/7/workload/assignment-preview${query}`);

	beforeEach(() => {
		vi.mocked(lookupMembership).mockReset();
		vi.mocked(getAssignmentMarks).mockReset().mockResolvedValue([]);
	});

	it.each([
		["?cardId=5", { cardId: 5 }],
		["?dueDate=2026-12-11", { dueDate: "2026-12-11" }],
		["?sprintId=3", { sprintId: 3 }],
		["", {}],
	])("answers any member for %j", async (query, target) => {
		membership("member");
		const res = await get(query);
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ members: [] });
		expect(getAssignmentMarks).toHaveBeenCalledWith({}, 7, target);
	});

	it.each([
		"?cardId=0",
		"?cardId=99999999999",
		"?cardId=5&dueDate=2026-12-11",
		"?cardId=5&sprintId=3",
		"?sprintId=99999999999",
		"?dueDate=2026-02-30",
		"?startDate=soon",
	])("rejects %s", async (query) => {
		membership("member");
		expect((await get(query)).status).toBe(400);
		expect(getAssignmentMarks).not.toHaveBeenCalled();
	});

	it("answers 404 for a missing card and for a non-member", async () => {
		membership("member");
		vi.mocked(getAssignmentMarks).mockResolvedValue(null);
		expect((await get("?cardId=5")).status).toBe(404);
		membership(null);
		expect((await get("?cardId=5")).status).toBe(404);
	});
});
