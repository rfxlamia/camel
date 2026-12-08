import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ query: null as any, userId: 0, alice: 0 }));
vi.mock("../lib/helpers.js", () => ({
	lookupMembership: async (userId: number, workspaceId: number) => {
		const result = await state.query.query(
			`SELECT role FROM workspace_members WHERE user_id=$1 AND workspace_id=$2`,
			[userId, workspaceId],
		);
		return result.rows[0]?.role ?? null;
	},
}));

import { applySchema } from "../db/migrate.js";
import { pool } from "../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../db/scratch-schema-test-support.js";
import { requireWorkspaceMember } from "../middleware/workspace.js";
import { createCardEditingManager } from "./card-editing.js";
import { createCardEditingRouter } from "./card-editing-router.js";

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"editing presence HTTP authorization",
	() => {
		let scratch: ScratchSchema,
			ws: number,
			otherWs: number,
			bob: number,
			cardId: number,
			foreignId: number,
			trackerId: number,
			deletedId: number;
		const app = express();
		app.use(express.json());
		app.use((req, _res, next) => {
			req.user = {
				id: state.userId,
				username: "fixture",
				displayName: state.userId === state.alice ? "Alice" : "Bob",
				email: null,
				emailVerified: true,
				needsUsername: false,
			};
			next();
		});
		beforeAll(async () => {
			scratch = await createScratchSchema("editing_http");
			const q = scratch.client;
			state.query = q;
			await applySchema(q);
			const users = await q.query(
				`INSERT INTO users(username,display_name,password_hash) VALUES ($1,'Alice','x'),($2,'Bob','x') RETURNING id`,
				[randomUUID(), randomUUID()],
			);
			state.alice = users.rows[0].id;
			bob = users.rows[1].id;
			state.userId = state.alice;
			const w = await q.query(
				`INSERT INTO workspaces(name,owner_user_id) VALUES ('One',$1),('Two',$2) RETURNING id`,
				[state.alice, bob],
			);
			ws = w.rows[0].id;
			otherWs = w.rows[1].id;
			await q.query(
				`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner'),($3,$4,'owner')`,
				[ws, state.alice, otherWs, bob],
			);
			async function card(
				workspaceId: number,
				column: boolean,
				key: number,
				deleted = false,
			) {
				const st = await q.query(
					`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour) VALUES ($1,'status',$2,0.5,'#888') RETURNING id`,
					[workspaceId, `Status ${key}`],
				);
				const col = column
					? await q.query(
							`INSERT INTO columns(workspace_id,title,position) VALUES ($1,'Todo',0.5) RETURNING id`,
							[workspaceId],
						)
					: null;
				const c = await q.query(
					`INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position,deleted_at) VALUES ($1,$2,$3,$4,'Task',0.5,$5) RETURNING id`,
					[
						workspaceId,
						col?.rows[0].id ?? null,
						st.rows[0].id,
						key,
						deleted ? new Date() : null,
					],
				);
				return c.rows[0].id as number;
			}
			cardId = await card(ws, true, 1);
			foreignId = await card(otherWs, true, 1);
			trackerId = await card(ws, false, 2);
			deletedId = await card(ws, true, 3, true);
			app.use(
				"/workspaces/:workspaceId",
				createCardEditingRouter({
					query: q,
					requireMember: requireWorkspaceMember,
					manager: createCardEditingManager({
						presence: null,
						isRedisAvailable: () => false,
					}),
				}),
			);
		});
		afterAll(async () => {
			await scratch?.drop();
			await pool.end();
		});
		const post = (target: number, body: unknown) =>
			request(app).post(`/workspaces/${target}/presence/editing`).send(body);
		it("uses authenticated identity even if client supplies another user/name", async () => {
			expect(
				(
					await post(ws, {
						cardId,
						sessionId: "cycle-a",
						editing: true,
						userId: bob,
						displayName: "Spoof",
					})
				).status,
			).toBe(204);
			const response = await request(app).get(
				`/workspaces/${ws}/presence/editing`,
			);
			expect(response.status).toBe(200);
			expect(
				response.body.map((row: any) => [
					row.cardId,
					row.userId,
					row.displayName,
				]),
			).toEqual([[cardId, state.alice, "Alice"]]);
		});
		it("rejects malformed payloads, nonmembers and wrong/deleted/tracker cards", async () => {
			for (const body of [
				{ cardId: 0, sessionId: "a", editing: true },
				{ cardId: 1.2, sessionId: "a", editing: true },
				{ cardId: 2147483648, sessionId: "a", editing: true },
				{ cardId: String(cardId), sessionId: "a", editing: true },
				{ cardId, sessionId: "bad:namespace", editing: true },
				{ cardId, sessionId: "a", editing: "true" },
			])
				expect((await post(ws, body)).status).toBe(400);
			state.userId = bob;
			expect(
				(await post(ws, { cardId, sessionId: "b", editing: true })).status,
			).toBe(404);
			state.userId = state.alice;
			for (const id of [foreignId, trackerId, deletedId])
				expect(
					(await post(ws, { cardId: id, sessionId: "b", editing: true }))
						.status,
				).toBe(404);
		});
		it("rechecks editor membership and live cards on every GET", async () => {
			await scratch.client.query(
				`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'member')`,
				[ws, bob],
			);
			state.userId = bob;
			expect(
				(await post(ws, { cardId, sessionId: "bob-a", editing: true })).status,
			).toBe(204);
			state.userId = state.alice;
			expect(
				(await request(app).get(`/workspaces/${ws}/presence/editing`)).body,
			).toHaveLength(2);
			await scratch.client.query(
				`DELETE FROM workspace_members WHERE workspace_id=$1 AND user_id=$2`,
				[ws, bob],
			);
			expect(
				(await request(app).get(`/workspaces/${ws}/presence/editing`)).body,
			).toHaveLength(1);
			await scratch.client.query(
				`UPDATE cards SET deleted_at=now() WHERE id=$1`,
				[cardId],
			);
			expect(
				(await request(app).get(`/workspaces/${ws}/presence/editing`)).body,
			).toEqual([]);
		});
	},
);
