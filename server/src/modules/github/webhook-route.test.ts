import request from "supertest";
import { describe, expect, it } from "vitest";
import type { GithubWebhookDeps } from "./index.js";
import {
	buildWebhookTestApp,
	signedHeaders,
	TEST_SECRET,
} from "./webhook-test-support.js";

// Any database access in these paths is a bug: fail loudly if touched.
const untouchableDb = new Proxy(
	{},
	{
		get() {
			throw new Error("database must not be touched");
		},
	},
) as GithubWebhookDeps["db"];

const ping = JSON.stringify({ zen: "Design for failure." });

function app(overrides: Partial<GithubWebhookDeps> = {}) {
	return buildWebhookTestApp({
		db: untouchableDb,
		secret: TEST_SECRET,
		handlers: {},
		...overrides,
	});
}

describe("POST /api/github/webhook (no database)", () => {
	it("returns 503 when no webhook secret is configured", async () => {
		const res = await request(app({ secret: undefined }))
			.post("/api/github/webhook")
			.set(signedHeaders(ping, "ping"))
			.send(ping);
		expect(res.status).toBe(503);
	});

	it("returns 401 for a missing signature", async () => {
		const headers: Record<string, string> = signedHeaders(ping, "ping");
		delete headers["X-Hub-Signature-256"];
		const res = await request(app())
			.post("/api/github/webhook")
			.set(headers)
			.send(ping);
		expect(res.status).toBe(401);
	});

	it("returns 401 for a signature made with another secret", async () => {
		const res = await request(app())
			.post("/api/github/webhook")
			.set(signedHeaders(ping, "ping", undefined, "wrong-secret"))
			.send(ping);
		expect(res.status).toBe(401);
	});

	it("returns 401 when the body is not raw JSON bytes", async () => {
		const res = await request(app())
			.post("/api/github/webhook")
			.set({ ...signedHeaders(ping, "ping"), "Content-Type": "text/plain" })
			.send(ping);
		expect(res.status).toBe(401);
	});

	it("returns 400 when the delivery id header is missing", async () => {
		const headers: Record<string, string> = signedHeaders(ping, "ping");
		delete headers["X-GitHub-Delivery"];
		const res = await request(app())
			.post("/api/github/webhook")
			.set(headers)
			.send(ping);
		expect(res.status).toBe(400);
		expect(res.body.error).toEqual(expect.any(String));
	});

	it("returns 400 for a signed body that is not JSON", async () => {
		const notJson = "{not json";
		const res = await request(app())
			.post("/api/github/webhook")
			.set(signedHeaders(notJson, "issues"))
			.send(notJson);
		expect(res.status).toBe(400);
	});

	it("ignores events without a handler, writes nothing, and passes CSRF", async () => {
		const res = await request(app())
			.post("/api/github/webhook")
			.set(signedHeaders(ping, "ping"))
			.send(ping);
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ ignored: true });
	});
});
