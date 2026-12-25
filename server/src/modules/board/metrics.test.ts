import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockComputeFlowMetrics = vi.fn();
const mockComputeMetricsHistory = vi.fn();
const mockReadFlowTimeline = vi.fn();

vi.mock("../../lib/flow-timeline.js", () => ({
	readFlowTimeline: (...args: unknown[]) => mockReadFlowTimeline(...args),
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

const timeline = [{ createdAt: new Date("2026-11-01T00:00:00Z") }];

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

beforeEach(() => {
	mockReadFlowTimeline.mockReset().mockResolvedValue(timeline);
	mockComputeFlowMetrics.mockReset().mockReturnValue({ throughput: 1 });
	mockComputeMetricsHistory.mockReset().mockReturnValue([{ week: "W1" }]);
});

describe("GET /metrics", () => {
	it("computes flow metrics from the workspace's timeline", async () => {
		const res = await request(createApp()).get("/workspaces/7/metrics");

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ throughput: 1 });
		expect(mockReadFlowTimeline).toHaveBeenCalledWith(7);
		expect(mockComputeFlowMetrics).toHaveBeenCalledWith(timeline, {
			windowDays: undefined,
		});
	});

	it.each([
		1, 14, 365,
	])("passes windowDays=%i through as a number", async (windowDays) => {
		const res = await request(createApp()).get(
			`/workspaces/7/metrics?windowDays=${windowDays}`,
		);

		expect(res.status).toBe(200);
		expect(mockComputeFlowMetrics).toHaveBeenCalledWith(expect.any(Array), {
			windowDays,
		});
	});

	it("treats an empty windowDays as absent", async () => {
		const res = await request(createApp()).get(
			"/workspaces/7/metrics?windowDays=",
		);

		expect(res.status).toBe(200);
		expect(mockComputeFlowMetrics).toHaveBeenCalledWith(expect.any(Array), {
			windowDays: undefined,
		});
	});

	it.each([
		"windowDays=abc",
		"windowDays=0",
		"windowDays=-3",
		"windowDays=1.5",
		"windowDays=366",
		"windowDays=1e2",
		"windowDays=1&windowDays=2",
	])("rejects %s without querying", async (query) => {
		const res = await request(createApp()).get(
			`/workspaces/7/metrics?${query}`,
		);

		expect(res.status).toBe(400);
		expect(res.body).toEqual({
			error: "windowDays must be an integer between 1 and 365",
		});
		expect(mockReadFlowTimeline).not.toHaveBeenCalled();
		expect(mockComputeFlowMetrics).not.toHaveBeenCalled();
	});

	it("surfaces a query failure as a 500", async () => {
		mockReadFlowTimeline.mockRejectedValue(new Error("db down"));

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
		expect(mockReadFlowTimeline).not.toHaveBeenCalled();
	});

	it.each([1, 4, 26])("accepts weeks=%i", async (weeks) => {
		const res = await request(createApp()).get(
			`/workspaces/7/metrics/history?weeks=${weeks}`,
		);

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ weeks: [{ week: "W1" }] });
		expect(mockReadFlowTimeline).toHaveBeenCalledWith(7);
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
