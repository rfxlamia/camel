import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { logger, requestContext } from "../lib/logger.js";
import { requestContextMiddleware } from "./request-context.js";

function run(inbound?: string, path = "/x") {
	const req = { get: vi.fn(() => inbound), method: "GET", path } as any;
	const res = Object.assign(new EventEmitter(), {
		setHeader: vi.fn(),
		statusCode: 200,
	}) as any;
	let storeId: string | undefined;
	requestContextMiddleware()(req, res, () => {
		storeId = requestContext.getStore()?.requestId;
	});
	return { req, res, storeId };
}

describe("requestContextMiddleware", () => {
	it("honors a safe inbound x-request-id and binds it to the context", () => {
		const { req, res, storeId } = run("abc-123");
		expect(req.id).toBe("abc-123");
		expect(storeId).toBe("abc-123");
		expect(res.setHeader).toHaveBeenCalledWith("X-Request-Id", "abc-123");
	});

	it("replaces a malformed inbound id with a generated one", () => {
		const { req, res } = run("bad id\r\nX-Evil: 1");
		expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
		expect(res.setHeader).toHaveBeenCalledWith("X-Request-Id", req.id);
	});

	it("generates an id when none is supplied", () => {
		const { req } = run(undefined);
		expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
	});

	it("includes requestId in the request completed log line", () => {
		const info = vi.spyOn(logger, "info").mockImplementation(() => {});
		const { res } = run("abc-123");
		res.emit("finish");
		expect(info).toHaveBeenCalledWith(
			expect.objectContaining({ requestId: "abc-123", status: 200 }),
			"request completed",
		);
		info.mockRestore();
	});

	it("never logs an invite token from the path", () => {
		const info = vi.spyOn(logger, "info").mockImplementation(() => {});
		const token = "Z".repeat(43);
		const { res } = run(undefined, `/${token}/join`);
		res.emit("finish");
		const fields = info.mock.calls[0][0] as unknown as { path: string };
		expect(fields.path).toBe("/:token/join");
		expect(JSON.stringify(info.mock.calls)).not.toContain(token);
		info.mockRestore();
	});
});
