import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../db/pool.js";
import { aiAccess, tokens } from "./ai-tokens.js";

describe.skipIf(process.env.RUN_INTEGRATION !== "1")("Camel setup", () => {
	let user: number, workspace: number;
	const app = express();
	app.use(express.json());
	app.use("/ai/:workspaceId", aiAccess);
	app.use(
		"/:workspaceId/tokens",
		(req, _res, next) => {
			req.user = { id: user } as Express.Request["user"];
			next();
		},
		tokens,
	);
	const grant = { name: "Test", days: 7, scopes: ["tasks:read"] };
	const issue = () =>
		request(app)
			.post("/" + workspace + "/tokens/setup")
			.send(grant)
			.expect(201);
	beforeEach(async () => {
		user = (
			await pool.query(
				"insert into users(username, display_name,password_hash,email_verified) values($1,'Test','-',true) returning id",
				[randomUUID()],
			)
		).rows[0].id;
		workspace = (
			await pool.query(
				"insert into workspaces(name,owner_user_id) values('Test',$1) returning id",
				[user],
			)
		).rows[0].id;
		await pool.query(
			"insert into workspace_members(workspace_id,user_id,role) values($1,$2,'owner')",
			[workspace, user],
		);
	});
	afterEach(async () => {
		await pool.query("delete from users where id=$1", [user]);
	});
	it("issues pending codes separately from existing credentials", async () => {
		const path = "/" + workspace + "/tokens";
		const old = (await request(app).post(path).send(grant).expect(201)).body;
		await request(app)
			.post(path + "/setup")
			.send({ ...grant, scopes: [] })
			.expect(400);
		const { body, headers } = await issue();
		expect(headers["cache-control"]).toBe("no-store");
		expect(body.code).toMatch(/^setup_[0-9a-f]{64}$/);
		expect(body.token).toBeUndefined();
		const row = (
			await pool.query(
				"select *,extract(epoch from expires_at-now())::int as seconds from ai_setups where id=$1",
				[body.id],
			)
		).rows[0];
		expect(row).toMatchObject(grant);
		expect(row.seconds).toBeGreaterThan(290);
		expect(row.seconds).toBeLessThanOrEqual(300);
		expect(JSON.stringify(row)).not.toContain(body.code);
		const check = (key: string) =>
			request(app)
				.get("/ai/" + workspace + "/grants")
				.set("Authorization", "Bearer " + key);
		await check(body.code).expect(401);
		await check(old.token).expect(200);
		expect((await request(app).get(path)).body).toHaveLength(1);
		await request(app)
			.delete(path + "/" + old.item.id)
			.expect(204);
		await check(old.token).expect(401);
	});
	const claim = (code: string, w = workspace) =>
		request(app)
			.post("/ai/" + w + "/setup/claim")
			.send({ code });
	const redeem = (device: string) =>
		request(app)
			.post("/ai/" + workspace + "/setup/redeem")
			.send({ device });
	const path = (id: number) => "/" + workspace + "/tokens/setup/" + id;
	const approve = (id: number, match: string) =>
		request(app).post(path(id)).send({ match });
	it("binds a single device and exchanges only after matching approval", async () => {
		const { id, code } = (await issue()).body;
		await claim(code, workspace + 1).expect(404);
		const pair = await Promise.all([claim(code), claim(code)]);
		expect(pair.map((r) => r.status).sort()).toEqual([200, 404]);
		const { device, match } = pair.find((r) => r.status === 200)!.body;
		await redeem(device).expect(202);
		await approve(id, match === "000000" ? "111111" : "000000").expect(404);
		expect((await request(app).get(path(id))).body).toEqual({
			state: "claimed",
		});
		const owner = user;
		const other = (
			await pool.query(
				"insert into users(username,display_name,password_hash) values($1,'Other','-') returning id",
				[randomUUID()],
			)
		).rows[0].id;
		try {
			await pool.query(
				"insert into workspace_members(workspace_id,user_id,role) values($1,$2,'member')",
				[workspace, other],
			);
			user = other;
			await approve(id, match).expect(404);
		} finally {
			user = owner;
			await pool.query("delete from users where id=$1", [other]);
		}
		await approve(id, match).expect(200);
		await redeem("device_" + "a".repeat(64)).expect(404);
		await redeem(code).expect(400);
		const results = await Promise.all([redeem(device), redeem(device)]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
		const key = results.find((r) => r.status === 200)?.body.token;
		const grants = await request(app)
			.get("/ai/" + workspace + "/grants")
			.set("Authorization", "Bearer " + key)
			.expect(200);
		expect(grants.body.scopes).toEqual(grant.scopes);
		await request(app).delete(path(id)).expect(404);
		expect((await request(app).get(path(id))).body.state).toBe("redeemed");
		await pool.query(
			"UPDATE ai_setups SET expires_at=now()-interval '2 seconds' WHERE id=$1",
			[id],
		);
		await issue();
		expect((await request(app).get(path(id))).body.state).toBe("redeemed");
		await redeem(device).expect(404);
		await approve(id, match).expect(404);
	});
	it.each([
		"cancel",
		"expire",
		"leave",
	])("prevents exchange after %s", async (action) => {
		const { id, code } = (await issue()).body;
		const { device, match } = (await claim(code).expect(200)).body;
		await approve(id, match).expect(200);
		if (action === "cancel") await request(app).delete(path(id)).expect(204);
		if (action === "expire")
			await pool.query("update ai_setups set expires_at=now() where id=$1", [
				id,
			]);
		if (action === "leave")
			await pool.query("delete from workspace_members where workspace_id=$1", [
				workspace,
			]);
		await redeem(device).expect(404);
	});
});
