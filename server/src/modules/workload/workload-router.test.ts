import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/helpers.js", () => ({
	lookupMembership: vi.fn(),
}));
vi.mock("../../db/kysely.js", () => ({ db: {} }));
vi.mock("./workload-query.js", () => ({
	getWorkspaceWorkload: vi.fn(),
}));
vi.mock("./workload-items.js", () => ({
	listMemberOpenItems: vi.fn(),
	listAgingItems: vi.fn(),
	listOverdueItems: vi.fn(),
}));

import { lookupMembership } from "../../lib/helpers.js";
import {
	listAgingItems,
	listMemberOpenItems,
	listOverdueItems,
} from "./workload-items.js";
import { getWorkspaceWorkload } from "./workload-query.js";
import { workloadRouter } from "./workload-router.js";

function app() {
	const instance = express();
	instance.use((req, _res, next) => {
		req.user = { id: 1, username: "alice" } as express.Request["user"];
		next();
	});
	instance.use("/workspaces/:workspaceId", workloadRouter);
	return instance;
}

describe("GET /workspaces/:workspaceId/workload", () => {
	beforeEach(() => {
		vi.mocked(lookupMembership).mockReset();
		vi.mocked(getWorkspaceWorkload).mockReset();
	});

	it("rejects an invalid workspace id with the shared 400 body", async () => {
		const res = await request(app()).get("/workspaces/abc/workload");
		expect(res.status).toBe(400);
		expect(res.body).toEqual({
			error: "workspaceId must be an integer",
			fieldErrors: { workspaceId: "workspaceId must be an integer" },
		});
		expect(lookupMembership).not.toHaveBeenCalled();
	});

	it("hides the workspace from a non-member", async () => {
		vi.mocked(lookupMembership).mockResolvedValue(null);
		const res = await request(app()).get("/workspaces/7/workload");
		expect(res.status).toBe(404);
		expect(getWorkspaceWorkload).not.toHaveBeenCalled();
	});

	it("returns the workload for a member", async () => {
		vi.mocked(lookupMembership).mockResolvedValue("member");
		const payload = { members: [], unassigned: 0 };
		vi.mocked(getWorkspaceWorkload).mockResolvedValue(payload);
		const res = await request(app()).get("/workspaces/7/workload");
		expect(res.status).toBe(200);
		expect(res.body).toEqual(payload);
		expect(getWorkspaceWorkload).toHaveBeenCalledWith({}, 7);
	});
});

describe("GET /workspaces/:workspaceId/workload/members/:userId/items", () => {
	beforeEach(() => {
		vi.mocked(lookupMembership).mockReset();
		vi.mocked(listMemberOpenItems).mockReset();
	});

	it("rejects a bad user id with fieldErrors", async () => {
		const res = await request(app()).get(
			"/workspaces/7/workload/members/abc/items",
		);
		expect(res.status).toBe(400);
		expect(res.body).toEqual({
			error: "userId must be an integer",
			fieldErrors: { userId: "userId must be an integer" },
		});
	});

	it("hides the workspace from a non-member viewer", async () => {
		vi.mocked(lookupMembership).mockResolvedValue(null);
		const res = await request(app()).get(
			"/workspaces/7/workload/members/2/items",
		);
		expect(res.status).toBe(404);
		expect(listMemberOpenItems).not.toHaveBeenCalled();
	});

	it("answers 404 for a target who is not a member", async () => {
		vi.mocked(lookupMembership)
			.mockResolvedValueOnce("member")
			.mockResolvedValueOnce(null);
		const res = await request(app()).get(
			"/workspaces/7/workload/members/2/items",
		);
		expect(res.status).toBe(404);
		expect(res.body).toEqual({ error: "Not found" });
		expect(lookupMembership).toHaveBeenLastCalledWith(2, 7);
		expect(listMemberOpenItems).not.toHaveBeenCalled();
	});

	it("returns the member's open items", async () => {
		vi.mocked(lookupMembership).mockResolvedValue("member");
		vi.mocked(listMemberOpenItems).mockResolvedValue([]);
		const res = await request(app()).get(
			"/workspaces/7/workload/members/2/items",
		);
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ items: [] });
		expect(listMemberOpenItems).toHaveBeenCalledWith({}, 7, 2);
	});
});

describe("GET /workspaces/:workspaceId/workload/attention", () => {
	beforeEach(() => {
		vi.mocked(lookupMembership).mockReset();
		vi.mocked(listAgingItems).mockReset();
		vi.mocked(listOverdueItems).mockReset();
	});

	it("rejects an invalid workspace id with the shared 400 body", async () => {
		const res = await request(app()).get("/workspaces/abc/workload/attention");
		expect(res.status).toBe(400);
		expect(res.body.fieldErrors).toEqual({
			workspaceId: "workspaceId must be an integer",
		});
	});

	it("hides the workspace from a non-member", async () => {
		vi.mocked(lookupMembership).mockResolvedValue(null);
		const res = await request(app()).get("/workspaces/7/workload/attention");
		expect(res.status).toBe(404);
		expect(listOverdueItems).not.toHaveBeenCalled();
	});

	it("returns the aging and overdue items as of one instant", async () => {
		vi.mocked(lookupMembership).mockResolvedValue("member");
		vi.mocked(listAgingItems).mockResolvedValue([]);
		vi.mocked(listOverdueItems).mockResolvedValue([]);
		const res = await request(app()).get("/workspaces/7/workload/attention");
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ aging: [], overdue: [] });
		expect(listAgingItems).toHaveBeenCalledWith({}, 7, expect.any(Date));
		const now = vi.mocked(listAgingItems).mock.calls[0]?.[2];
		expect(listOverdueItems).toHaveBeenCalledWith({}, 7, now);
		expect(vi.mocked(listOverdueItems).mock.calls[0]?.[2]).toBe(now);
	});
});
