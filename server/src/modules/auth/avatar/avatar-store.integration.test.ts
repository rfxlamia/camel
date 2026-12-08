// DB integration test for the avatar store: users.avatar_config round-trips as
// JSONB, and getVisible only answers for the requester or a workspace teammate.
//
// Requires a running PostgreSQL instance. Gated behind RUN_INTEGRATION=1.
// Run:
//   RUN_INTEGRATION=1 npx vitest run src/modules/auth/avatar/avatar-store.integration.test.ts
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../../../db/pool.js";
import type { AvatarConfig } from "./avatar-config.js";
import { avatarStore } from "./avatar-store.js";

const RUN = Date.now();
const config: AvatarConfig = {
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

const userIds: number[] = [];
const workspaceIds: number[] = [];

async function seedUser(label: string, image: string | null): Promise<number> {
	const row = await pool.query(
		`INSERT INTO users (username, display_name, image)
     VALUES ($1, $2, $3) RETURNING id`,
		[`avatar-${label}-${RUN}`, `Avatar ${label}`, image],
	);
	userIds.push(row.rows[0].id);
	return row.rows[0].id;
}

async function seedWorkspace(ownerId: number, memberIds: number[]) {
	const row = await pool.query(
		`INSERT INTO workspaces (name, owner_user_id) VALUES ($1, $2) RETURNING id`,
		[`Avatar IT ${RUN}`, ownerId],
	);
	const workspaceId = row.rows[0].id;
	workspaceIds.push(workspaceId);
	await pool.query(
		`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`,
		[workspaceId, ownerId],
	);
	for (const memberId of memberIds) {
		await pool.query(
			`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')`,
			[workspaceId, memberId],
		);
	}
}

describe.skipIf(!process.env.RUN_INTEGRATION)("avatar store", () => {
	let me: number;
	let teammate: number;
	let stranger: number;

	beforeAll(async () => {
		me = await seedUser("me", null);
		teammate = await seedUser(
			"teammate",
			"https://avatars.githubusercontent.com/u/1",
		);
		stranger = await seedUser("stranger", null);
		await seedWorkspace(me, [teammate]);
		await seedWorkspace(stranger, []);
	});

	afterAll(async () => {
		await pool.query("DELETE FROM workspaces WHERE id = ANY($1)", [
			workspaceIds,
		]);
		await pool.query("DELETE FROM users WHERE id = ANY($1)", [userIds]);
		await pool.end();
	});

	it("saves, reads back and clears the caller's config", async () => {
		expect(await avatarStore.getOwn(me)).toBeNull();
		await avatarStore.save(me, config);
		expect(await avatarStore.getOwn(me)).toEqual(config);
		await avatarStore.clear(me);
		expect(await avatarStore.getOwn(me)).toBeNull();
	});

	it("shows the requester's own avatar", async () => {
		await avatarStore.save(me, config);
		expect(await avatarStore.getVisible(me, me)).toEqual({
			config,
			image: null,
		});
	});

	it("shows a teammate's avatar data", async () => {
		expect(await avatarStore.getVisible(me, teammate)).toEqual({
			config: null,
			image: "https://avatars.githubusercontent.com/u/1",
		});
	});

	it("hides someone who shares no workspace", async () => {
		expect(await avatarStore.getVisible(me, stranger)).toBeUndefined();
		expect(await avatarStore.getVisible(stranger, teammate)).toBeUndefined();
	});
});
