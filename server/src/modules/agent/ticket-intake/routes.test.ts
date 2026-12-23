import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Single resettable factory for ../../../lib/helpers.js — Tasks 6 and 7 extend THIS
// mock (vi.mock allows exactly one factory per module path per file; never
// redeclare it when those tasks add their describes to this file).
const mockLookupMembership = vi.fn();
const mockRecordActivity = vi.fn();
vi.mock("../../../lib/helpers.js", () => ({
	lookupMembership: (...args: unknown[]) => mockLookupMembership(...args),
	recordActivity: (...args: unknown[]) => mockRecordActivity(...args),
}));
vi.mock("../../../db/kysely.js", () => ({
	db: {
		transaction: () => ({
			execute: (run: (trx: unknown) => unknown) => run({}),
		}),
	},
}));
vi.mock("../../../auth.js", () => ({
	requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
const mockCheckChatLimit = vi.fn().mockResolvedValue({ isLocked: false });
const mockPeekChatLimit = vi.fn().mockResolvedValue({ isLocked: false });
const mockPeekSubmitLimit = vi.fn();
const mockRecordSubmitSuccess = vi.fn();
const mockCreateLinearIssue = vi.fn();
const mockCreateLinearComment = vi.fn();
const mockGetLabelId = vi.fn().mockResolvedValue("label-bug-id");
const mockIsTicketIntakeConfigured = vi.fn().mockReturnValue(true);
const mockExtractTicketFields = vi.fn();
const mockAssertAgentSpendAllowed = vi.fn();
const { MockAgentSpendKillSwitchError } = vi.hoisted(() => ({
	MockAgentSpendKillSwitchError: class extends Error {
		readonly code: string;

		constructor(message: string, code = "AGENT_SPEND_KILL_SWITCH") {
			super(message);
			this.code = code;
		}
	},
}));
vi.mock("../spend-kill-switch.js", () => ({
	AGENT_SPEND_KILL_SWITCH_RESPONSE: {
		error: "Agent spend is disabled by kill switch",
		code: "AGENT_SPEND_KILL_SWITCH",
	},
	assertAgentSpendAllowed: (...args: unknown[]) =>
		mockAssertAgentSpendAllowed(...args),
	AgentSpendKillSwitchError: MockAgentSpendKillSwitchError,
}));

const mockGetTicketHistory = vi.fn();
const mockCheckCompleteness = vi.fn(
	(extraction: { title: string; expected: string; actual: string }) => {
		if (!extraction.title) {
			return {
				ready: false,
				missingFields: ["title"],
				question: "What's a short title?",
			};
		}
		if (!extraction.expected || !extraction.actual) {
			return {
				ready: false,
				missingFields: ["expected", "actual"],
				question: "What did you expect vs. what actually happened?",
			};
		}
		return { ready: true };
	},
);
const mockInferTypeFromClassifierAnswer = (text: string) => {
	const normalized = text.trim().toLowerCase();
	if (/\bbug(s)?\b/.test(normalized)) return "Bug";
	if (/\bfeature(s)?\b/.test(normalized)) return "Feature";
	if (/\bimprovement(s)?\b/.test(normalized)) return "Improvement";
	return null;
};
vi.mock("./rate-limits.js", () => ({
	checkChatLimit: (...args: unknown[]) => mockCheckChatLimit(...args),
	peekChatLimit: (...args: unknown[]) => mockPeekChatLimit(...args),
	peekSubmitLimit: (...args: unknown[]) => mockPeekSubmitLimit(...args),
	recordSubmitSuccess: (...args: unknown[]) => mockRecordSubmitSuccess(...args),
}));
vi.mock("./linear-client.js", () => ({
	createLinearIssue: (...args: unknown[]) => mockCreateLinearIssue(...args),
	createLinearComment: (...args: unknown[]) => mockCreateLinearComment(...args),
	getLabelId: (...args: unknown[]) => mockGetLabelId(...args),
	isTicketIntakeConfigured: (...args: unknown[]) =>
		mockIsTicketIntakeConfigured(...args),
}));
vi.mock("./retry.js", () => ({
	executeWithRetry: async (
		op: () => Promise<unknown>,
		opts: { maxAttempts: number },
	) => {
		let attempt = 0;
		for (;;) {
			attempt++;
			try {
				return await op();
			} catch (err: unknown) {
				const status = (err as { status?: number })?.status ?? 500;
				const retryable = status >= 500;
				if (!retryable) throw { retryable: false, cause: err };
				if (attempt >= opts.maxAttempts) throw { retryable: true, cause: err };
			}
		}
	},
}));
vi.mock("./history.js", () => ({
	getTicketHistory: (...args: unknown[]) => mockGetTicketHistory(...args),
}));
vi.mock("./completeness.js", () => ({
	checkCompleteness: (...args: unknown[]) => mockCheckCompleteness(...args),
	inferTypeFromClassifierAnswer: (...args: unknown[]) =>
		mockInferTypeFromClassifierAnswer(...args),
}));

vi.mock("../../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
}));
// The route imports extractTicketFields from ./llm.js directly, so mock it
// directly.
vi.mock("./llm.js", () => ({
	extractTicketFields: (...args: unknown[]) => mockExtractTicketFields(...args),
}));

import { publishEvent } from "../../../realtime.js";
import { ticketIntakeRouter } from "./routes.js";

const mockPublishEvent = vi.mocked(publishEvent);

async function flush() {
	await new Promise((resolve) => setImmediate(resolve));
	await new Promise((resolve) => setImmediate(resolve));
}

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
	(req as Record<string, unknown>).user = { id: 7, displayName: "Bob" };
	next();
});
app.use("/api", ticketIntakeRouter);

describe("POST /api/workspaces/:workspaceId/ticket-intake/chat", () => {
	beforeEach(() => {
		mockExtractTicketFields.mockReset();
		mockAssertAgentSpendAllowed.mockReset();
		mockIsTicketIntakeConfigured.mockReset().mockReturnValue(true);
		mockLookupMembership.mockReset().mockResolvedValue("member");
		mockCheckChatLimit.mockReset().mockResolvedValue({ isLocked: false });
	});

	it("returns the existing not-configured 503 before guard or extraction", async () => {
		mockIsTicketIntakeConfigured.mockReturnValueOnce(false);

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({ message: "follow up" });

		expect(res.status).toBe(503);
		expect(res.body).toEqual({ error: "Ticket intake is not configured" });
		expect(mockAssertAgentSpendAllowed).not.toHaveBeenCalled();
		expect(mockExtractTicketFields).not.toHaveBeenCalled();
	});

	it("returns 400 for malformed workspace and message before guard or extraction", async () => {
		const malformedWorkspace = await request(app)
			.post("/api/workspaces/not-a-number/ticket-intake/chat")
			.send({ message: "valid" });
		expect(malformedWorkspace.status).toBe(400);
		expect(mockAssertAgentSpendAllowed).not.toHaveBeenCalled();

		const malformedMessage = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({ message: "   " });
		expect(malformedMessage.status).toBe(400);
		expect(mockAssertAgentSpendAllowed).not.toHaveBeenCalled();
		expect(mockExtractTicketFields).not.toHaveBeenCalled();
	});

	it("asks a classifier-directing question on turn 1 for non-auto-error entry points", async () => {
		mockAssertAgentSpendAllowed.mockImplementation(() => {
			throw new MockAgentSpendKillSwitchError(
				"Agent spend is disabled by kill switch",
			);
		});
		mockExtractTicketFields.mockResolvedValueOnce({
			title: "",
			description: "kanban-nya aneh",
			expected: "",
			actual: "",
			repro: "",
			type: null,
		});

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({
				message: "kanban-nya aneh",
				isFirstTurn: true,
				autoError: false,
			});

		expect(res.status).toBe(200);
		expect(res.body.ready).toBe(false);
		expect(res.body).toEqual({
			ready: false,
			question:
				"What kind of issue is this — a bug, a feature request, or an improvement?",
		});
		expect(mockCheckChatLimit).not.toHaveBeenCalled();
		expect(mockAssertAgentSpendAllowed).not.toHaveBeenCalled();
		expect(mockExtractTicketFields).not.toHaveBeenCalled();
	});

	it("preserves the real chat quota across repeated spend denials", async () => {
		const limiter =
			await vi.importActual<typeof import("./rate-limits.js")>(
				"./rate-limits.js",
			);
		limiter.resetRateLimitsForTesting();
		mockCheckChatLimit.mockImplementation(limiter.checkChatLimit);
		mockPeekChatLimit.mockImplementation(limiter.peekChatLimit);
		mockExtractTicketFields.mockResolvedValue({
			title: "Bug title",
			description: "Description",
			expected: "Expected",
			actual: "Actual",
			repro: "Repro",
			type: "Bug",
		});
		mockAssertAgentSpendAllowed.mockImplementation(() => {
			throw new MockAgentSpendKillSwitchError("Spend disabled");
		});

		const send = () =>
			request(app)
				.post("/api/workspaces/1/ticket-intake/chat")
				.send({
					message: "More detail",
					conversationHistory: [{ role: "user", content: "Bug" }],
				});
		const denied = await send();
		const retried = await send();
		expect(denied.status).toBe(503);
		expect(retried.status).toBe(503);
		expect((await limiter.peekChatLimit(1)).isLocked).toBe(false);

		mockAssertAgentSpendAllowed.mockReset();
		const admitted = await send();
		const overLimit = await send();
		expect(admitted.status).toBe(200);
		expect(overLimit.status).toBe(429);
		limiter.resetRateLimitsForTesting();
	});

	it("returns the typed 503 denial before extracting a valid chat turn", async () => {
		mockExtractTicketFields.mockResolvedValueOnce({
			title: "Bug title",
			description: "Description",
			expected: "Expected",
			actual: "Actual",
			repro: "Repro",
			type: "Bug",
		});
		mockAssertAgentSpendAllowed.mockImplementation(() => {
			throw new MockAgentSpendKillSwitchError(
				"Typed spend-denial message",
				"AGENT_SPEND_KILL_SWITCH",
			);
		});

		const send = () =>
			request(app)
				.post("/api/workspaces/1/ticket-intake/chat")
				.send({
					message: "More detail",
					conversationHistory: [{ role: "user", content: "Bug" }],
				});
		const res = await send();
		const retry = await send();

		expect(res.status).toBe(503);
		expect(retry.status).toBe(503);
		expect(res.body).toEqual({
			error: "Agent spend is disabled by kill switch",
			code: "AGENT_SPEND_KILL_SWITCH",
		});
		expect(mockCheckChatLimit).not.toHaveBeenCalled();
		expect(mockAssertAgentSpendAllowed).toHaveBeenCalledTimes(2);
		expect(mockExtractTicketFields).not.toHaveBeenCalled();
	});

	it("returns ready:true with a draft when accumulated input is already detailed (fast path)", async () => {
		mockExtractTicketFields.mockResolvedValueOnce({
			title: "Drag-drop breaks",
			description: "desc",
			expected: "card moves",
			actual: "card snaps back",
			repro: "drag card X",
			type: "Bug",
		});

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({
				message: "bug",
				conversationHistory: [{ role: "user", content: "kanban-nya aneh" }],
			});

		expect(res.status).toBe(200);
		expect(res.body.ready).toBe(true);
		expect(res.body.draft).toBeDefined();
		expect(res.body.question).toBeUndefined();
		expect(mockAssertAgentSpendAllowed).toHaveBeenCalledTimes(1);
		expect(mockExtractTicketFields).toHaveBeenCalledTimes(1);
	});

	it("asks a specific clarifying question when accumulated input is still vague (guided path)", async () => {
		mockExtractTicketFields.mockResolvedValueOnce({
			title: "Kanban aneh",
			description: "desc",
			expected: "",
			actual: "",
			repro: "",
			type: "Bug",
		});

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({
				message: "bug",
				conversationHistory: [{ role: "user", content: "kanban-nya aneh" }],
			});

		expect(res.status).toBe(200);
		expect(res.body.ready).toBe(false);
		expect(res.body.question).toMatch(/expect|actual/i);
	});

	it("returns 404 with no draft data for a user who is not a workspace member", async () => {
		mockLookupMembership.mockResolvedValueOnce(null);

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({
				message: "kanban-nya aneh",
				isFirstTurn: true,
				autoError: false,
			});

		expect(res.status).toBe(404);
		expect(res.body).toEqual({ error: "Not found" });
		expect(mockAssertAgentSpendAllowed).not.toHaveBeenCalled();
		expect(mockExtractTicketFields).not.toHaveBeenCalled();
		expect(res.body.draft).toBeUndefined();
	});

	it("skips classifier and forces type Bug when autoError is true", async () => {
		mockExtractTicketFields.mockResolvedValueOnce({
			title: "Runtime error",
			description: "TypeError in console",
			expected: "Page loads",
			actual: "White screen",
			repro: "Open /board",
			type: null,
		});

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({
				message: "TypeError: cannot read property",
				isFirstTurn: true,
				autoError: true,
			});

		expect(res.status).toBe(200);
		expect(res.body.ready).toBe(true);
		expect(res.body.question).toBeUndefined();
		expect(res.body.draft?.type).toBe("Bug");
	});
});

describe("POST /api/workspaces/:workspaceId/ticket-intake/submit", () => {
	beforeEach(() => {
		mockLookupMembership.mockReset().mockResolvedValue("member");
		mockPeekSubmitLimit.mockReset().mockResolvedValue({ isLocked: false });
		mockRecordSubmitSuccess.mockReset();
		mockCreateLinearIssue.mockReset();
		mockCreateLinearComment.mockReset().mockResolvedValue(undefined);
		mockPublishEvent.mockReset();
		mockRecordActivity.mockReset().mockResolvedValue(undefined);
	});

	it("responds 202 immediately and eventually publishes success on first-try issueCreate", async () => {
		mockCreateLinearIssue.mockResolvedValueOnce({
			issueId: "issue-9",
			issueUrl: "https://linear.app/cam/issue/CAM-1",
			issueIdentifier: "CAM-1",
		});

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/submit")
			.send({ title: "Bug title", description: "desc", type: "Bug" });

		expect(res.status).toBe(202);

		await flush();
		expect(mockPublishEvent).toHaveBeenCalledWith(
			1,
			expect.objectContaining({
				type: "ticket_intake.submit_result",
				success: true,
				issueUrl: "https://linear.app/cam/issue/CAM-1",
				issueIdentifier: "CAM-1",
			}),
		);
	});

	it("reports eventual success after transient 500-class failures, consuming quota exactly once", async () => {
		mockCreateLinearIssue
			.mockRejectedValueOnce({ status: 500 })
			.mockRejectedValueOnce({ status: 500 })
			.mockResolvedValueOnce({
				issueId: "issue-9",
				issueUrl: "https://linear.app/cam/issue/CAM-2",
				issueIdentifier: "CAM-2",
			});

		await request(app)
			.post("/api/workspaces/1/ticket-intake/submit")
			.send({ title: "Bug title", description: "desc", type: "Bug" });

		await flush();
		expect(mockPublishEvent).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ success: true }),
		);
		expect(mockRecordSubmitSuccess).toHaveBeenCalledTimes(1);
	});

	it("reports failure quickly on a 400-class error with no retry", async () => {
		mockCreateLinearIssue.mockRejectedValueOnce({ status: 422 });

		await request(app)
			.post("/api/workspaces/1/ticket-intake/submit")
			.send({ title: "Bug title", description: "desc", type: "Bug" });

		await flush();
		expect(mockCreateLinearIssue).toHaveBeenCalledTimes(1);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ success: false, retryable: false }),
		);
	});

	it("reports graceful failure after all 10 retries are exhausted on 500-class errors", async () => {
		mockCreateLinearIssue.mockRejectedValue({ status: 500 });

		await request(app)
			.post("/api/workspaces/1/ticket-intake/submit")
			.send({ title: "Bug title", description: "desc", type: "Bug" });

		await flush();
		expect(mockCreateLinearIssue).toHaveBeenCalledTimes(10);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ success: false, retryable: true }),
		);
		expect(mockRecordSubmitSuccess).not.toHaveBeenCalled();
	});

	it("still reports overall success when issueCreate succeeds but createLinearComment fails", async () => {
		mockCreateLinearIssue.mockResolvedValueOnce({
			issueId: "uuid-issue-3",
			issueUrl: "https://linear.app/cam/issue/CAM-3",
			issueIdentifier: "CAM-3",
		});
		mockCreateLinearComment.mockRejectedValueOnce(new Error("comment failed"));

		await request(app)
			.post("/api/workspaces/1/ticket-intake/submit")
			.send({ title: "Bug title", description: "desc", type: "Bug" });

		await flush();
		expect(mockCreateLinearComment).toHaveBeenCalledWith(
			expect.objectContaining({ issueId: "uuid-issue-3" }),
		);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ success: true }),
		);
	});

	it("returns 409 immediately without calling createLinearIssue when the submit rate limit is locked", async () => {
		mockPeekSubmitLimit.mockResolvedValueOnce({ isLocked: true });

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/submit")
			.send({ title: "Bug title", description: "desc", type: "Bug" });

		expect(res.status).toBe(409);
		expect(mockCreateLinearIssue).not.toHaveBeenCalled();
	});
});

describe("POST /api/workspaces/:workspaceId/ticket-intake/chat rate limit", () => {
	beforeEach(() => {
		mockAssertAgentSpendAllowed.mockReset();
		mockExtractTicketFields.mockReset();
		mockLookupMembership.mockReset().mockResolvedValue("member");
		mockCheckChatLimit.mockReset().mockResolvedValue({ isLocked: false });
	});

	it("returns 429 with retryAfterMs when chat rate limit is exceeded", async () => {
		mockPeekChatLimit.mockResolvedValueOnce({
			isLocked: true,
			retryAfterMs: 5000,
		});

		const res = await request(app)
			.post("/api/workspaces/1/ticket-intake/chat")
			.send({
				message: "follow up",
				conversationHistory: [{ role: "user", content: "first" }],
			});

		expect(res.status).toBe(429);
		expect(res.body).toEqual({
			error: "Too many chat messages",
			retryAfterMs: 5000,
		});
		expect(mockAssertAgentSpendAllowed).not.toHaveBeenCalled();
		expect(mockExtractTicketFields).not.toHaveBeenCalled();
	});
});

describe("GET /api/workspaces/:workspaceId/ticket-intake/history", () => {
	beforeEach(() => {
		mockLookupMembership.mockReset().mockResolvedValue("member");
		mockGetTicketHistory.mockReset();
	});

	it("returns 2 entries for a card with recorded history", async () => {
		mockGetTicketHistory.mockResolvedValueOnce([
			{
				title: "T1",
				issueUrl: "https://linear.app/cam/issue/CAM-1",
				createdAt: "2026-07-01T00:00:00Z",
			},
			{
				title: "T2",
				issueUrl: "https://linear.app/cam/issue/CAM-2",
				createdAt: "2026-06-30T00:00:00Z",
			},
		]);

		const res = await request(app).get(
			"/api/workspaces/1/ticket-intake/history?cardId=42",
		);

		expect(res.status).toBe(200);
		expect(res.body.tickets).toHaveLength(2);
	});

	it("returns an empty array for a card with no history", async () => {
		mockGetTicketHistory.mockResolvedValueOnce([]);

		const res = await request(app).get(
			"/api/workspaces/1/ticket-intake/history?cardId=99",
		);

		expect(res.status).toBe(200);
		expect(res.body.tickets).toEqual([]);
	});

	it("returns 404 for a user who is not a workspace member", async () => {
		mockLookupMembership.mockResolvedValueOnce(null);

		const res = await request(app).get(
			"/api/workspaces/1/ticket-intake/history?cardId=42",
		);

		expect(res.status).toBe(404);
	});
});
