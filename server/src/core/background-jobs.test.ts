import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	cleanupExpiredSessions: vi.fn(async () => undefined),
	pruneWebhookDeliveries: vi.fn(async () => 0),
	initNotificationService: vi.fn(),
	startDueDateScheduler: vi.fn(),
	startWorkItemLatencyReporter: vi.fn(),
	pSubscribe: vi.fn(async () => undefined),
	duplicate: vi.fn(),
	order: [] as string[],
}));

vi.mock("../auth.js", () => ({
	cleanupExpiredSessions: mocks.cleanupExpiredSessions,
}));
vi.mock("../modules/github/index.js", () => ({
	pruneWebhookDeliveries: mocks.pruneWebhookDeliveries,
}));
vi.mock("../modules/notifications/index.js", () => ({
	initNotificationService: mocks.initNotificationService,
	startDueDateScheduler: mocks.startDueDateScheduler,
}));
vi.mock("./work-item-latency.js", () => ({
	startWorkItemLatencyReporter: mocks.startWorkItemLatencyReporter,
}));
vi.mock("../db/redis.js", () => ({
	connectRedis: vi.fn(),
	getRedisClient: () => ({
		duplicate: mocks.duplicate,
		on: vi.fn(),
	}),
}));

import { startBackgroundJobs, stopBackgroundJobs } from "./background-jobs.js";

describe("BACKGROUND_JOBS switch", () => {
	const original = process.env["BACKGROUND_JOBS"];

	beforeEach(() => {
		vi.useFakeTimers();
		mocks.order.length = 0;
		mocks.cleanupExpiredSessions.mockClear();
		mocks.pruneWebhookDeliveries.mockClear();
		mocks.initNotificationService.mockReset();
		mocks.startDueDateScheduler.mockReset();
		mocks.startWorkItemLatencyReporter.mockReset();
		mocks.pSubscribe.mockClear();
		mocks.duplicate.mockReset();
		mocks.duplicate.mockImplementation(() => ({
			on: vi.fn(),
			connect: vi.fn(async () => undefined),
			quit: vi.fn(async () => undefined),
			pSubscribe: mocks.pSubscribe,
		}));
		mocks.initNotificationService.mockImplementation(() =>
			mocks.order.push("notifications"),
		);
		mocks.startDueDateScheduler.mockImplementation(() => {
			mocks.order.push("scheduler");
			return setInterval(() => undefined, 60_000);
		});
		mocks.startWorkItemLatencyReporter.mockImplementation(() => {
			mocks.order.push("latency");
			return setInterval(() => undefined, 60_000);
		});
		mocks.cleanupExpiredSessions.mockImplementation(async () => {
			mocks.order.push("cleanup");
		});
		mocks.pruneWebhookDeliveries.mockImplementation(async () => {
			mocks.order.push("prune");
			return 0;
		});
	});

	afterEach(() => {
		stopBackgroundJobs();
		vi.useRealTimers();
		if (original === undefined) delete process.env["BACKGROUND_JOBS"];
		else process.env["BACKGROUND_JOBS"] = original;
	});

	it("BACKGROUND_JOBS=off starts no timers or subscribers", async () => {
		process.env["BACKGROUND_JOBS"] = "off";

		await startBackgroundJobs();

		expect(vi.getTimerCount()).toBe(0);
		expect(mocks.startDueDateScheduler).not.toHaveBeenCalled();
		expect(mocks.startWorkItemLatencyReporter).not.toHaveBeenCalled();
		expect(mocks.initNotificationService).not.toHaveBeenCalled();
		expect(mocks.cleanupExpiredSessions).not.toHaveBeenCalled();
		expect(mocks.pruneWebhookDeliveries).not.toHaveBeenCalled();
		expect(mocks.duplicate).not.toHaveBeenCalled();
		expect(mocks.pSubscribe).not.toHaveBeenCalled();
	});

	it.each([
		["unset", undefined],
		["on", "on"],
	])("starts every job in the original order when %s", async (_label, value) => {
		if (value === undefined) delete process.env["BACKGROUND_JOBS"];
		else process.env["BACKGROUND_JOBS"] = value;

		await startBackgroundJobs();

		expect(mocks.pSubscribe).toHaveBeenCalledTimes(1);
		expect(mocks.order).toEqual([
			"notifications",
			"scheduler",
			"latency",
			"cleanup",
			"prune",
		]);
		// scheduler + latency reporter + 24h cleanup (sessions, webhook ids)
		expect(vi.getTimerCount()).toBe(3);
		await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
		expect(mocks.pruneWebhookDeliveries).toHaveBeenCalledTimes(2);
	});
});

describe("HTTP and SSE stay active under off (source contract)", () => {
	const dir = dirname(fileURLToPath(import.meta.url));
	const indexSrc = readFileSync(join(dir, "..", "index.ts"), "utf8");
	const jobsSrc = readFileSync(join(dir, "background-jobs.ts"), "utf8");

	it("references BACKGROUND_JOBS only in background-jobs.ts", () => {
		expect(jobsSrc).toContain("BACKGROUND_JOBS");
		expect(indexSrc).not.toContain("BACKGROUND_JOBS");
	});

	it("index.ts recovers before listening and mounts routes unconditionally", () => {
		expect(indexSrc).toMatch(
			/^server = await listenAfterRecovery\(recoverInterruptedAgentBoards,/m,
		);
		expect(indexSrc).toMatch(/^\s*app\.listen\(port,/m);
		expect(indexSrc).toMatch(/^app\.use\("\/api", api\);/m);
		expect(indexSrc).toMatch(/^app\.use\(createChatRouter\(\)\);/m);
		expect(indexSrc).toMatch(/^app\.use\("\/api", createAgentRouter\(\)\);/m);
	});
});
