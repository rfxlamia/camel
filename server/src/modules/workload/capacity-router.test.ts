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
	listWeeklyHours: vi.fn(),
	setWeeklyMinutes: vi.fn(),
}));

import { lookupMembership } from "../../lib/helpers.js";
import { capacityRouter } from "./capacity-router.js";
import { listWeeklyHours, setWeeklyMinutes } from "./capacity-store.js";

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
		vi.mocked(listWeeklyHours).mockReset();
		vi.mocked(setWeeklyMinutes).mockReset();
	});

	it("lets any member read every member's hours", async () => {
		membership("member");
		const members = [{ userId: 2, weeklyMinutes: null }];
		vi.mocked(listWeeklyHours).mockResolvedValue(members);
		const res = await request(app()).get("/workspaces/7/workload/capacity");
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ members });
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
