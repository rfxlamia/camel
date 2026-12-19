import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	query: vi.fn(),
}));

vi.mock("../../db/pool.js", () => ({
	pool: { query: (...args: unknown[]) => mocks.query(...args) },
}));

import { aiAccess } from "./ai-tokens.js";

const token = `camel_${"ab".repeat(32)}`;

function app() {
	const instance = express();
	instance.use(express.json({ type: "application/json" }));
	instance.use("/api/ai/:workspaceId", aiAccess, (_req, res) => {
		res.status(204).end();
	});
	return instance;
}

function granted(scopes: string[]) {
	return {
		rows: [
			{
				id: 4,
				username: "ada",
				display_name: "Ada",
				email: null,
				email_verified: false,
				scopes,
			},
		],
	};
}

beforeEach(() => {
	mocks.query.mockReset();
});

describe("AI bearer access", () => {
	it("rejects a missing or malformed bearer before looking up a token", async () => {
		const server = app();
		expect(await request(server).get("/api/ai/9/board")).toMatchObject({
			status: 401,
		});
		expect(
			await request(server)
				.get("/api/ai/9/board")
				.set("Authorization", "Bearer camel_short"),
		).toMatchObject({ status: 401 });
		expect(mocks.query).not.toHaveBeenCalled();
	});

	it("rejects an unknown, expired, or other-workspace token", async () => {
		mocks.query.mockResolvedValue({ rows: [] });
		const response = await request(app())
			.get("/api/ai/9/board")
			.set("Authorization", `Bearer ${token}`);
		expect(response.status).toBe(401);
		const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
		expect(sql).toContain("expires_at>now()");
		expect(sql).toContain("workspace_id");
		expect(params[1]).toBe("9");
	});

	it("rejects a token that lacks the route scope", async () => {
		mocks.query.mockResolvedValue(granted(["tasks:read"]));
		const response = await request(app())
			.post("/api/ai/9/cards")
			.set("Authorization", `Bearer ${token}`)
			.send({ title: "A" });
		expect(response.status).toBe(403);
	});

	it("rejects a write that is not JSON", async () => {
		mocks.query.mockResolvedValue(granted(["tasks:create"]));
		const response = await request(app())
			.post("/api/ai/9/cards")
			.set("Authorization", `Bearer ${token}`)
			.set("Content-Type", "text/plain")
			.send("title");
		expect(response.status).toBe(415);
	});

	it("requires an integer version for update, move, and delete", async () => {
		mocks.query.mockResolvedValue(
			granted(["tasks:update", "tasks:move", "tasks:delete", "tasks:create"]),
		);
		const server = app();
		const auth = { Authorization: `Bearer ${token}` };
		expect(
			await request(server).patch("/api/ai/9/cards/3").set(auth).send({}),
		).toMatchObject({
			status: 400,
			body: { error: "Card version required" },
		});
		expect(
			await request(server)
				.patch("/api/ai/9/cards/3")
				.set(auth)
				.send({ version: 1.5 }),
		).toMatchObject({ status: 400 });
		expect(
			await request(server).post("/api/ai/9/cards/3/move").set(auth).send({}),
		).toMatchObject({ status: 400 });
		expect(
			await request(server).delete("/api/ai/9/cards/3").set(auth).send({}),
		).toMatchObject({ status: 400 });
		expect(
			await request(server)
				.patch("/api/ai/9/cards/3")
				.set(auth)
				.send({ version: 2 }),
		).toMatchObject({ status: 204 });
		expect(
			await request(server)
				.post("/api/ai/9/cards")
				.set(auth)
				.send({ title: "A" }),
		).toMatchObject({ status: 204 });
	});
});
