import type { NextFunction, Request, Response } from "express";
import { pathForLog } from "../lib/log-path.js";
import { logger } from "../lib/logger.js";
import { EPIC_DONE_MESSAGE, isEpicDoneError } from "../lib/work-item-epic.js";
import {
	isLiveSubtasksError,
	TASK_HAS_SUBTASKS_MESSAGE,
} from "../lib/work-item-subtasks.js";

const SENSITIVE_PATTERNS = [
	/\b(relation|table|column|constraint|index)\s+"[^"]+"\s+(does not exist|already exists)\b/i,
	/\b(pg_|mysql|sqlite|oracle|sql server)\b/i,
	/\b(sequelize|prisma|typeorm|knex)\b/i,
	/\b(ENOENT|EACCES|EPERM|EBUSY|EEXIST)\b/,
	/\b(open|read|write|unlink|rename|mkdir)\s+.*\/(etc|var|usr|tmp)/i,
	/\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND)\b/,
	/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?\b/,
	/\bat\s+.*\(.*:\d+:\d+\)/,
	/\bat\s+.*\.js:\d+:\d+/,
	/\b[A-Z_]+=\S+/,
	/\b(secret|password|token|key|api_key)\s*[:=]\s*\S+/i,
];

const SAFE_ERROR_PATTERNS = [
	/^(username|password|email|name)\s+(must|is|cannot|should)\b/i,
	/\b(required|invalid|too (long|short|many|few))\b/i,
	/\b(already (taken|exists|registered))\b/i,
	/\b(not found|forbidden|unauthorized)\b/i,
	/\b(version conflict)\b/i,
];

export interface SanitizedError {
	message: string;
	statusCode: number;
	code?: string;
}

export function sanitizeError(
	error: Error & { statusCode?: number; code?: string },
): SanitizedError {
	const statusCode = error.statusCode ?? 0;
	const originalMessage = error.message || "";

	const looksSensitive = SENSITIVE_PATTERNS.some((p) =>
		p.test(originalMessage),
	);
	const isSafe =
		!looksSensitive && SAFE_ERROR_PATTERNS.some((p) => p.test(originalMessage));

	if (isSafe) {
		return {
			message: originalMessage,
			statusCode: statusCode >= 400 && statusCode < 500 ? statusCode : 400,
			code: error.code,
		};
	}

	return {
		message: "internal server error",
		statusCode: 500,
		code: "INTERNAL_ERROR",
	};
}

/** A work-item rule that a database trigger enforces, as a 409 with a reason. */
function workItemRefusal(error: unknown): SanitizedError | null {
	if (isEpicDoneError(error)) {
		return { message: EPIC_DONE_MESSAGE, statusCode: 409, code: "epic_done" };
	}
	if (isLiveSubtasksError(error)) {
		return {
			message: TASK_HAS_SUBTASKS_MESSAGE,
			statusCode: 409,
			code: "task_has_subtasks",
		};
	}
	return null;
}

export function createErrorHandler() {
	// Sanitize CRLF characters to prevent log forging
	const sanitizeForLog = (value: string | undefined): string =>
		(value ?? "").replace(/[\r\n\u2028\u2029]/g, "_");

	return (
		err: Error & { statusCode?: number; code?: string },
		req: Request,
		res: Response,
		_next: NextFunction,
	): void => {
		// Guard: if headers already sent, delegate to Express default error handler
		if (res.headersSent) {
			_next(err);
			return;
		}

		const refusal = workItemRefusal(err);
		const sanitized = refusal ?? sanitizeError(err);

		// pino serializes `err` (message + stack) as JSON, so newlines in the
		// message cannot forge log lines; request fields are still sanitized.
		const logFields = {
			err,
			statusCode: err.statusCode,
			code: err.code,
			path: sanitizeForLog(pathForLog(req.path)),
			method: sanitizeForLog(req.method),
			ip: req.ip,
			userAgent: sanitizeForLog(req.get("user-agent")),
		};
		if (sanitized.statusCode >= 500) logger.error(logFields, "request failed");
		else logger.warn(logFields, "request failed");

		res.status(sanitized.statusCode).json({
			error: sanitized.message,
			...((refusal || process.env.NODE_ENV === "development") && {
				code: sanitized.code,
			}),
		});
	};
}
