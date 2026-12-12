// Shared setup for the GitHub issue integration tests (#269). Test-only.
import { randomInt, randomUUID } from "node:crypto";
import request from "supertest";
import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { handleIssuesEvent } from "./index.js";
import {
	buildWebhookTestApp,
	signedHeaders,
	TEST_SECRET,
} from "./webhook-test-support.js";

export type IssueFixture = {
	workspaceId: number;
	userId: number;
	repoId: number;
	doneColumnId: number;
	todoColumnId: number;
	doingColumnId: number;
};

const app = buildWebhookTestApp({
	db,
	secret: TEST_SECRET,
	handlers: { issues: handleIssuesEvent },
});

export async function cleanupIssueFixture(workspaceId: number) {
	for (const sql of [
		"DELETE FROM github_repo_connections WHERE workspace_id = $1",
		"DELETE FROM card_events WHERE workspace_id = $1",
		"DELETE FROM cards WHERE workspace_id = $1",
		"DELETE FROM columns WHERE workspace_id = $1",
		"DELETE FROM tracker_vocabularies WHERE workspace_id = $1",
		"DELETE FROM workspace_members WHERE workspace_id = $1",
		"DELETE FROM workspaces WHERE id = $1",
	]) {
		await pool.query(sql, [workspaceId]);
	}
}

async function addColumn(
	workspaceId: number,
	title: string,
	position: number,
	isDone: boolean,
) {
	const res = await pool.query<{ id: number }>(
		"INSERT INTO columns (workspace_id, title, position, is_done, wip_limit) VALUES ($1, $2, $3, $4, $5) RETURNING id",
		[workspaceId, title, position, isDone, isDone ? null : 1],
	);
	return res.rows[0]!.id;
}

/** Workspace with Done (first by position), To do and Doing (WIP 1 each). */
export async function setupIssueFixture(
	workspaceId: number,
	userId: number,
): Promise<IssueFixture> {
	await cleanupIssueFixture(workspaceId);
	await pool.query(
		"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, 'Sync Owner', 'test') ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, display_name = EXCLUDED.display_name",
		[userId, `gh_sync_${userId}`],
	);
	await pool.query(
		"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'Acme Sync', $2, false)",
		[workspaceId, userId],
	);
	await pool.query(
		"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
		[workspaceId, userId],
	);
	await seedTrackerVocabulary(db, workspaceId);
	return {
		workspaceId,
		userId,
		repoId: randomInt(100_000_000_000, 999_999_999_999),
		doneColumnId: await addColumn(workspaceId, "Done", 512, true),
		todoColumnId: await addColumn(workspaceId, "To do", 1024, false),
		doingColumnId: await addColumn(workspaceId, "Doing", 2048, false),
	};
}

export async function connectRepo(fixture: IssueFixture) {
	await pool.query(
		"INSERT INTO github_repo_connections (workspace_id, repo_id, repo_full_name, connected_by) VALUES ($1, $2, 'acme/app', $3)",
		[fixture.workspaceId, fixture.repoId, fixture.userId],
	);
}

export function issueBody(
	fixture: IssueFixture,
	number: number,
	action = "opened",
	createdAt: string = new Date().toISOString(),
) {
	return JSON.stringify({
		action,
		issue: {
			number,
			created_at: createdAt,
			title: "Fix login",
			body: "Steps to reproduce",
			html_url: `https://github.com/acme/app/issues/${number}`,
		},
		repository: { id: fixture.repoId },
	});
}

export function deliver(body: string, deliveryId: string = randomUUID()) {
	return request(app)
		.post("/api/github/webhook")
		.set(signedHeaders(body, "issues", deliveryId))
		.send(body);
}

export async function workspaceCards(workspaceId: number) {
	return db
		.selectFrom("cards")
		.select(["id", "column_id", "title", "description", "done_at"])
		.where("workspace_id", "=", workspaceId)
		.orderBy("id")
		.execute();
}
