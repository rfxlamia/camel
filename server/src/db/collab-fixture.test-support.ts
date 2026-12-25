// Fixtures for the #237 collaboration integration tests: two users, one
// workspace where only the first is a member, a foreign workspace, a column
// and helpers to insert cards. Ids are fixed so reruns stay idempotent.
import { seedTrackerVocabulary } from "../core/tracker-vocabulary-seed.js";
import { db } from "./kysely.js";
import { pool } from "./pool.js";

export type CollabFixture = {
	workspaceId: number;
	foreignWorkspaceId: number;
	member: { id: number; username: string; displayName: string };
	outsider: { id: number; username: string; displayName: string };
	columnId: number;
	foreignColumnId: number;
	statusId: number;
};

async function upsertUser(id: number, username: string, displayName: string) {
	await pool.query(
		`INSERT INTO users (id, username, display_name, password_hash)
     VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[id, username, displayName],
	);
}

async function upsertWorkspace(id: number, name: string, ownerId: number) {
	await pool.query(
		`INSERT INTO workspaces (id, name, owner_user_id, is_personal)
     VALUES ($1, $2, $3, false) ON CONFLICT (id) DO NOTHING`,
		[id, name, ownerId],
	);
	await pool.query(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'owner') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[id, ownerId],
	);
	await db
		.deleteFrom("tracker_vocabularies")
		.where("workspace_id", "=", id)
		.execute();
	await seedTrackerVocabulary(db, id);
}

export async function cleanupCollabFixture(base: number): Promise<void> {
	for (const ws of [base, base + 1]) {
		await pool.query("DELETE FROM card_events WHERE workspace_id = $1", [ws]);
		await pool.query("DELETE FROM notifications WHERE workspace_id = $1", [ws]);
		await pool.query("DELETE FROM cards WHERE workspace_id = $1", [ws]);
		await pool.query("DELETE FROM columns WHERE workspace_id = $1", [ws]);
		// Deleting the cards recorded them (#555).
		await pool.query("DELETE FROM card_flow_absences WHERE workspace_id = $1", [
			ws,
		]);
	}
}

/** `base` is the workspace id; `base + 1` is the foreign workspace and the
 * users are `base * 10 + 1..3`. */
export async function setupCollabFixture(base: number): Promise<CollabFixture> {
	await cleanupCollabFixture(base);
	const member = {
		id: base * 10 + 1,
		username: `collab${base}a`,
		displayName: "Collab Alice",
	};
	const outsider = {
		id: base * 10 + 2,
		username: `collab${base}b`,
		displayName: "Collab Bob",
	};
	await upsertUser(member.id, member.username, member.displayName);
	await upsertUser(outsider.id, outsider.username, outsider.displayName);
	await upsertWorkspace(base, "Collab WS", member.id);
	await upsertWorkspace(base + 1, "Foreign WS", outsider.id);
	const col = async (ws: number) =>
		(
			await pool.query(
				`INSERT INTO columns (title, position, is_done, workspace_id)
       VALUES ('Todo', 1000, false, $1) RETURNING id`,
				[ws],
			)
		).rows[0].id as number;
	const status = await db
		.selectFrom("tracker_vocabularies")
		.select("id")
		.where("workspace_id", "=", base)
		.where("kind", "=", "status")
		.where("slot", "=", "backlog")
		.executeTakeFirstOrThrow();
	return {
		workspaceId: base,
		foreignWorkspaceId: base + 1,
		member,
		outsider,
		columnId: await col(base),
		foreignColumnId: await col(base + 1),
		statusId: status.id,
	};
}

export async function insertCard(
	workspaceId: number,
	columnId: number | null,
	title = "Card",
): Promise<number> {
	const status = await db
		.selectFrom("tracker_vocabularies")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.where("slot", "=", "backlog")
		.executeTakeFirstOrThrow();
	const { rows } = await pool.query(
		`INSERT INTO cards (title, position, column_id, workspace_id, status_id)
     VALUES ($1, 1, $2, $3, $4) RETURNING id`,
		[title, columnId, workspaceId, status.id],
	);
	return rows[0].id;
}

export async function dropCollabWorkspaces(base: number): Promise<void> {
	await cleanupCollabFixture(base);
	for (const ws of [base, base + 1]) {
		await pool.query("DELETE FROM workspace_members WHERE workspace_id = $1", [
			ws,
		]);
		await pool.query("DELETE FROM workspaces WHERE id = $1", [ws]);
	}
}
