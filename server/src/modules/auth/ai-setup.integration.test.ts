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
});
