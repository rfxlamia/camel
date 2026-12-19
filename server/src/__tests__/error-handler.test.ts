import { describe, expect, it, vi } from "vitest";
import { logger } from "../lib/logger.js";
import {
	createErrorHandler,
	sanitizeError,
} from "../middleware/error-handler.js";

describe("Error Sanitization", () => {
	describe("sanitizeError", () => {
		it("should sanitize database errors", () => {
			const dbError = new Error('relation "users" does not exist');
			const sanitized = sanitizeError(dbError);
			expect(sanitized.message).not.toContain('relation "users"');
			expect(sanitized.message).toContain("internal server error");
		});

		it("should sanitize file system errors", () => {
			const fsError = new Error(
				"ENOENT: no such file or directory, open '/etc/passwd'",
			);
			const sanitized = sanitizeError(fsError);
			expect(sanitized.message).not.toContain("/etc/passwd");
			expect(sanitized.message).toContain("internal server error");
		});

		it("should sanitize network errors", () => {
			const networkError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
			const sanitized = sanitizeError(networkError);
			expect(sanitized.message).not.toContain("127.0.0.1:5432");
			expect(sanitized.message).toContain("internal server error");
		});

		it("should preserve user-facing validation errors", () => {
			const validationError = new Error("Username must be 3-32 characters");
			const sanitized = sanitizeError(validationError);
			expect(sanitized.message).toBe("Username must be 3-32 characters");
		});

		it("should handle errors without messages", () => {
			const error = new Error();
			const sanitized = sanitizeError(error);
			expect(sanitized.message).toBe("internal server error");
		});
	});

	describe("createErrorHandler", () => {
		it("never logs an invite token from the path", () => {
			const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
			const error = vi.spyOn(logger, "error").mockImplementation(() => {});
			const token = "Q".repeat(43);
			const req = {
				get: vi.fn(),
				method: "POST",
				path: `/invite-links/${token}/join`,
			} as any;
			const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as any;
			createErrorHandler()(new Error("boom"), req, res, vi.fn());
			const calls = [...warn.mock.calls, ...error.mock.calls];
			expect(JSON.stringify(calls)).not.toContain(token);
			expect(JSON.stringify(calls)).toContain("/invite-links/:token/join");
			warn.mockRestore();
			error.mockRestore();
		});

		it("should return generic error for 500 errors", () => {
			const handler = createErrorHandler();
			const req = { get: vi.fn() } as any;
			const res = {
				status: vi.fn().mockReturnThis(),
				json: vi.fn(),
			} as any;
			const next = vi.fn();

			const error = new Error("Database connection failed");
			handler(error, req, res, next);

			expect(res.status).toHaveBeenCalledWith(500);
			expect(res.json).toHaveBeenCalledWith({
				error: "internal server error",
			});
		});

		it("should preserve status code for known errors", () => {
			const handler = createErrorHandler();
			const req = { get: vi.fn() } as any;
			const res = {
				status: vi.fn().mockReturnThis(),
				json: vi.fn(),
			} as any;
			const next = vi.fn();

			const error = new Error("Not found") as any;
			error.statusCode = 404;
			handler(error, req, res, next);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(res.json).toHaveBeenCalledWith({
				error: "Not found",
			});
		});

		it("should log detailed errors server-side", () => {
			const logSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
			const handler = createErrorHandler();
			const req = { get: vi.fn() } as any;
			const res = {
				status: vi.fn().mockReturnThis(),
				json: vi.fn(),
			} as any;
			const next = vi.fn();

			const error = new Error("Sensitive database error");
			handler(error, req, res, next);

			expect(logSpy).toHaveBeenCalledWith(
				expect.objectContaining({ err: error }),
				"request failed",
			);
			logSpy.mockRestore();
		});
	});
});
