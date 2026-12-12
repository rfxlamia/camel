import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockHeartbeat = vi.fn();
const mockOnlineUsers = vi.fn();
const mockClearPresence = vi.fn();
const mockSseHandler = vi.fn();

vi.mock("../realtime.js", () => ({
	heartbeat: (...args: unknown[]) => mockHeartbeat(...args),
	onlineUsers: (...args: unknown[]) => mockOnlineUsers(...args),
	clearPresence: (...args: unknown[]) => mockClearPresence(...args),
	sseHandler: (...args: unknown[]) => mockSseHandler(...args),
	setCardEditing: vi.fn(),
	cardEditors: vi.fn(),
}));
vi.mock("../db/pool.js", () => ({ pool: { query: vi.fn() } }));
vi.mock("../middleware/workspace.js", () => ({
	requireWorkspaceMember: (_req: unknown, _res: unknown, next: () => void) =>
		next(),
}));

import { presenceRouter } from "./presence-router.js";

const user = { id: 3, name: "Ana", email: "ana@example.com" };

function createApp() {
	const app = express();
	app.use(express.json());
	app.use((req, _res, next) => {
		const scoped = req as express.Request & {
			workspace?: { workspaceId: number };
			user?: typeof user;
		};
		scoped.workspace = { workspaceId: 7 };
		scoped.user = user;
		next();
	});
	app.use("/workspaces/:workspaceId", presenceRouter);
	return app;
}

beforeEach(() => {
	mockHeartbeat.mockReset().mockResolvedValue(undefined);
	mockOnlineUsers.mockReset();
	mockClearPresence.mockReset().mockResolvedValue(undefined);
	mockSseHandler.mockReset();
});

describe("presenceRouter", () => {
	it("records a heartbeat for the scoped workspace and user", async () => {
		const res = await request(createApp()).post(
			"/workspaces/7/presence/heartbeat",
		);

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ ok: true });
		expect(mockHeartbeat).toHaveBeenCalledWith(7, user);
	});

	it("lists online users for the workspace", async () => {
		const users = [{ id: 3, name: "Ana" }];
		mockOnlineUsers.mockResolvedValue(users);

		const res = await request(createApp()).get("/workspaces/7/presence");

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ users });
		expect(mockOnlineUsers).toHaveBeenCalledWith(7, user);
	});

	it("clears the caller's presence and returns 204", async () => {
		const res = await request(createApp()).delete("/workspaces/7/presence");

		expect(res.status).toBe(204);
		expect(mockClearPresence).toHaveBeenCalledWith(7, 3);
	});

	it("hands the event stream to the SSE handler", async () => {
		mockSseHandler.mockImplementation(
			(_req: express.Request, res: express.Response) => {
				res.status(200).end("stream");
			},
		);

		const res = await request(createApp()).get("/workspaces/7/events/stream");

		expect(res.status).toBe(200);
		expect(mockSseHandler).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
		);
	});

	it("surfaces a presence store failure as a 500", async () => {
		mockHeartbeat.mockRejectedValue(new Error("redis down"));

		const res = await request(createApp()).post(
			"/workspaces/7/presence/heartbeat",
		);

		expect(res.status).toBe(500);
	});
});
