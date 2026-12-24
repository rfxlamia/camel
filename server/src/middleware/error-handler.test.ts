import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/logger.js", () => ({
	logger: { error: vi.fn(), warn: vi.fn() },
}));

import { logger } from "../lib/logger.js";
import { createErrorHandler } from "./error-handler.js";

const respond = (fields: object) => {
	const app = express();
	app.get("/", () => {
		throw Object.assign(new Error("epic 7 is done"), fields);
	});
	app.use(createErrorHandler());
	return request(app).get("/");
};

describe("createErrorHandler", () => {
	it("answers 409 when the database refuses an open Task under a Done Epic", async () => {
		const res = await respond({ code: "23514", constraint: "cards_done_epic" });
		expect(res.status).toBe(409);
		expect(res.body).toEqual({
			error: "This task's Epic is Done. Reopen the Epic first.",
			code: "epic_done",
		});
		expect(logger.warn).toHaveBeenCalledTimes(1);
		expect(logger.error).not.toHaveBeenCalled();
	});

	it("hides any other constraint error", async () => {
		const res = await respond({ code: "23514", constraint: "cards_epic_link" });
		expect(res.status).toBe(500);
		expect(res.body.error).toBe("internal server error");
	});
});
