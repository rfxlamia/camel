import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockComputeFlowMetrics = vi.fn();
const mockComputeMetricsHistory = vi.fn();
const mockExecute = vi.fn();
const builder = {
	select: vi.fn(),
	where: vi.fn(),
	execute: (...args: unknown[]) => mockExecute(...args),
};
const mockSelectFrom = vi.fn();

vi.mock("../../db/kysely.js", () => ({
	db: { selectFrom: (...args: unknown[]) => mockSelectFrom(...args) },
}));
vi.mock("../../core/metrics.js", () => ({
	computeFlowMetrics: (...args: unknown[]) => mockComputeFlowMetrics(...args),
	computeMetricsHistory: (...args: unknown[]) =>
		mockComputeMetricsHistory(...args),
}));
vi.mock("../../middleware/workspace.js", () => ({
	requireWorkspaceMember: (_req: unknown, _res: unknown, next: () => void) =>
		next(),
}));

import { metricsRouter } from "./metrics.js";

const created = new Date("2026-11-01T00:00:00Z");
const started = new Date("2026-11-02T00:00:00Z");
const done = new Date("2026-11-05T00:00:00Z");
const rows = [
	{ created_at: created, started_at: started, done_at: done },
	{ created_at: created, started_at: null, done_at: null },
];
const timeline = [
	{ createdAt: created, startedAt: started, doneAt: done },
	{ createdAt: created, startedAt: null, doneAt: null },
];

function createApp() {
	const app = express();
	app.use((req, _res, next) => {
		(
			req as express.Request & { workspace?: { workspaceId: number } }
		).workspace = { workspaceId: 7 };
		next();
	});
	app.use("/workspaces/:workspaceId", metricsRouter);
	return app;
}

function expectScopedTimelineQuery() {
	expect(mockSelectFrom).toHaveBeenCalledWith("cards");
	expect(builder.select).toHaveBeenCalledWith([
		"created_at",
		"started_at",
		"done_at",
	]);
	expect(builder.where).toHaveBeenCalledWith("workspace_id", "=", 7);
	expect(builder.where).toHaveBeenCalledWith("deleted_at", "is", null);
	expect(builder.where).toHaveBeenCalledWith("column_id", "is not", null);
}

beforeEach(() => {
	builder.select.mockReset().mockReturnValue(builder);
	builder.where.mockReset().mockReturnValue(builder);
	mockSelectFrom.mockReset().mockReturnValue(builder);
	mockExecute.mockReset().mockResolvedValue(rows);
	mockComputeFlowMetrics.mockReset().mockReturnValue({ throughput: 1 });
	mockComputeMetricsHistory.mockReset().mockReturnValue([{ week: "W1" }]);
});

describe("GET /metrics", () => {
	it("computes flow metrics from the workspace's live board cards", async () => {
		const res = await request(createApp()).get("/workspaces/7/metrics");

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ throughput: 1 });
		expectScopedTimelineQuery();
		expect(mockComputeFlowMetrics).toHaveBeenCalledWith(timeline, {
			windowDays: undefined,
		});
	});

	it("passes windowDays through as a number", async () => {
		await request(createApp()).get("/workspaces/7/metrics?windowDays=14");

		expect(mockComputeFlowMetrics).toHaveBeenCalledWith(expect.any(Array), {
			windowDays: 14,
		});
	});

	it("surfaces a query failure as a 500", async () => {
		mockExecute.mockRejectedValue(new Error("db down"));

		const res = await request(createApp()).get("/workspaces/7/metrics");

		expect(res.status).toBe(500);
	});
});

describe("GET /metrics/history", () => {
	it.each([
		"0",
		"27",
		"1.5",
		"abc",
	])("rejects weeks=%s without querying", async (weeks) => {
		const res = await request(createApp()).get(
			`/workspaces/7/metrics/history?weeks=${weeks}`,
		);

		expect(res.status).toBe(400);
		expect(res.body).toEqual({
			error: "weeks must be an integer between 1 and 26",
		});
		expect(mockSelectFrom).not.toHaveBeenCalled();
	});

	it.each([1, 4, 26])("accepts weeks=%i", async (weeks) => {
		const res = await request(createApp()).get(
			`/workspaces/7/metrics/history?weeks=${weeks}`,
		);

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ weeks: [{ week: "W1" }] });
		expectScopedTimelineQuery();
		expect(mockComputeMetricsHistory).toHaveBeenCalledWith(timeline, {
			weeks,
		});
	});

	it("leaves weeks to the default when absent", async () => {
		await request(createApp()).get("/workspaces/7/metrics/history");

		expect(mockComputeMetricsHistory).toHaveBeenCalledWith(timeline, {
			weeks: undefined,
		});
	});
});
