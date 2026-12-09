import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../db/kysely.js", () => ({ db: {} }));

import { createAvatarRouter } from "./avatar-router.js";
import type { AvatarStore } from "./avatar-store.js";

const config = {
	v: 1,
	face: 2,
	hair: 3,
	eyes: 1,
	mouth: 4,
	outfit: 5,
	accessory: 1,
	facialHair: 1,
	bg: 2,
};

function fakeStore(overrides: Partial<AvatarStore> = {}): AvatarStore {
	return {
		getOwn: vi.fn(async () => null),
		save: vi.fn(async () => {}),
		clear: vi.fn(async () => {}),
		getVisible: vi.fn(async () => undefined),
		...overrides,
	};
}

function app(store: AvatarStore) {
	const instance = express();
	instance.use(express.json());
	instance.use((req, _res, next) => {
		req.user = { id: 1 } as never;
		next();
	});
	instance.use("/api/avatars", createAvatarRouter(store));
	return instance;
}

describe("avatar router", () => {
	it("returns the caller's config and the part counts", async () => {
		const res = await request(
			app(fakeStore({ getOwn: vi.fn(async () => config) })),
		).get("/api/avatars/me");
		expect(res.status).toBe(200);
		expect(res.body.config).toEqual(config);
		expect(res.body.parts).toMatchObject({ hair: 33, bg: 7 });
	});

	it("saves a valid config and rejects an invalid one with the shared 400 body", async () => {
		const store = fakeStore();
		const ok = await request(app(store)).put("/api/avatars/me").send(config);
		expect(ok.status).toBe(200);
		expect(store.save).toHaveBeenCalledWith(1, config);

		const bad = await request(app(store))
			.put("/api/avatars/me")
			.send({ ...config, hair: 99 });
		expect(bad.status).toBe(400);
		expect(bad.body).toEqual({
			error: "hair is out of range",
			fieldErrors: { hair: "hair is out of range" },
		});
		expect(store.save).toHaveBeenCalledTimes(1);
	});

	it("clears the caller's avatar", async () => {
		const store = fakeStore();
		const res = await request(app(store)).delete("/api/avatars/me");
		expect(res.status).toBe(204);
		expect(store.clear).toHaveBeenCalledWith(1);
	});

	it("previews a config as a locked-down svg", async () => {
		const res = await request(app(fakeStore()))
			.get("/api/avatars/preview")
			.query({ ...config, v: undefined });
		expect(res.status).toBe(200);
		expect(res.headers["content-type"]).toContain("image/svg+xml");
		expect(res.headers["content-security-policy"]).toBe("default-src 'none'");
		expect(res.headers["x-content-type-options"]).toBe("nosniff");
		const body = Buffer.isBuffer(res.body) ? res.body.toString() : res.text;
		expect(body).toContain('viewBox="0 0 306 294"');
	});

	it.each([
		["a missing part", { face: "1" }],
		["an out-of-range part", { ...config, v: undefined, eyes: "9" }],
		["a non-number", { ...config, v: undefined, mouth: "two" }],
	])("rejects a preview with %s", async (_label, query) => {
		const res = await request(app(fakeStore()))
			.get("/api/avatars/preview")
			.query(query);
		expect(res.status).toBe(400);
	});

	it("serves a teammate's avatar with an etag and answers 304 on a match", async () => {
		const store = fakeStore({
			getVisible: vi.fn(async () => ({ config, image: null })),
		});
		const first = await request(app(store)).get("/api/avatars/7");
		expect(first.status).toBe(200);
		expect(first.headers["cache-control"]).toBe("private, no-cache");
		const etag = first.headers.etag;
		expect(etag).toMatch(/^"[^"]+"$/);
		expect(store.getVisible).toHaveBeenCalledWith(1, 7);

		const again = await request(app(store))
			.get("/api/avatars/7")
			.set("If-None-Match", etag);
		expect(again.status).toBe(304);
	});

	it("answers 404 for a user who shares no workspace", async () => {
		const res = await request(app(fakeStore())).get("/api/avatars/7");
		expect(res.status).toBe(404);
		expect(res.headers["cache-control"]).toBe("no-store");
	});

	// A cached 404 kept showing initials after the user saved an avatar.
	it("answers an uncached 404 for a teammate with no avatar and no photo", async () => {
		const res = await request(
			app(
				fakeStore({
					getVisible: vi.fn(async () => ({ config: null, image: null })),
				}),
			),
		).get("/api/avatars/7");
		expect(res.status).toBe(404);
		expect(res.headers["cache-control"]).toBe("no-store");
		expect(res.headers["cache-control"]).not.toMatch(/max-age/);
	});

	it.each([
		"https://avatars.githubusercontent.com/u/1?v=4",
		"https://lh3.googleusercontent.com/a/abc=s96-c",
	])("redirects to an allowed provider photo %s", async (image) => {
		const res = await request(
			app(
				fakeStore({ getVisible: vi.fn(async () => ({ config: null, image })) }),
			),
		).get("/api/avatars/7");
		expect(res.status).toBe(302);
		expect(res.headers.location).toBe(image);
		expect(res.headers["cache-control"]).toBe("private, max-age=300");
	});

	it.each([
		"http://avatars.githubusercontent.com/u/1",
		"https://avatars.githubusercontent.com.evil.test/u/1",
		"https://evil.test/avatars.githubusercontent.com",
		"https://lh9.googleusercontent.com/a/abc",
		"javascript:alert(1)",
		"not a url",
	])("does not redirect to %s", async (image) => {
		const res = await request(
			app(
				fakeStore({ getVisible: vi.fn(async () => ({ config: null, image })) }),
			),
		).get("/api/avatars/7");
		expect(res.status).toBe(404);
		expect(res.headers["cache-control"]).toBe("no-store");
	});

	it("draws the saved avatar instead of the provider photo", async () => {
		const res = await request(
			app(
				fakeStore({
					getVisible: vi.fn(async () => ({
						config,
						image: "https://avatars.githubusercontent.com/u/1",
					})),
				}),
			),
		).get("/api/avatars/7");
		expect(res.status).toBe(200);
		expect(res.headers["content-type"]).toContain("image/svg+xml");
	});

	it("rejects a user id that is not a positive integer", async () => {
		const res = await request(app(fakeStore())).get("/api/avatars/abc");
		expect(res.status).toBe(400);
	});
});
