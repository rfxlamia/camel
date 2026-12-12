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

import { lookupMembership } from "../../lib/helpers.js";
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
		const payload = { members: [] };
		vi.mocked(getWorkspaceWorkload).mockResolvedValue(payload);
		const res = await request(app()).get("/workspaces/7/workload");
		expect(res.status).toBe(200);
		expect(res.body).toEqual(payload);
		expect(getWorkspaceWorkload).toHaveBeenCalledWith({}, 7);
	});
});
