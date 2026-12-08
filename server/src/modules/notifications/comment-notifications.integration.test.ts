// #237 B1: comment notifications (mentioned, replied, commented) against a real DB.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/notifications/comment-notifications
import "dotenv/config";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { domainBus, EVENTS } from "../../events.js";
import { initNotificationService, registerPush } from "./service.js";

const BASE = 2390;
const ids = {
	carol: BASE * 10 + 3,
	dave: BASE * 10 + 4,
	erin: BASE * 10 + 5,
	gone: BASE * 10 + 6,
};

let fx: CollabFixture;
let teardown: (() => void) | undefined;
const push = vi.fn();

async function addMember(id: number, username: string) {
	await pool.query(
		`INSERT INTO users (id, username, display_name, password_hash)
     VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[id, username, username],
	);
	await pool.query(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
		[fx.workspaceId, id],
	);
}

async function comment(cardId: number, authorId: number, body: string) {
	const { rows } = await pool.query(
		`INSERT INTO card_comments (card_id, workspace_id, author_id, body)
     VALUES ($1, $2, $3, $4) RETURNING id`,
		[cardId, fx.workspaceId, authorId, body],
	);
	return rows[0].id as number;
}

function emit(cardId: number, commentId: number, body: string) {
	domainBus.emit(EVENTS.COMMENT_CREATED, {
		type: EVENTS.COMMENT_CREATED,
		workspaceId: fx.workspaceId,
		actorId: fx.member.id,
		payload: {
			cardId,
			cardTitle: "Launch",
			commentId,
			body,
			actorDisplayName: "Alice",
		},
	});
}

async function rows(cardId: number) {
	const { rows } = await pool.query(
		`SELECT user_id, type, title, body, card_id FROM notifications
     WHERE card_id = $1 ORDER BY user_id`,
		[cardId],
	);
	return rows;
}

beforeEach(async () => {
	fx = await setupCollabFixture(BASE);
	await addMember(ids.carol, "carol");
	await addMember(ids.dave, "dave");
	await addMember(ids.erin, "erin");
	await addMember(ids.gone, "gone");
	push.mockReset();
	registerPush(push);
	teardown = initNotificationService();
});

afterEach(() => {
	teardown?.();
	teardown = undefined;
	registerPush(() => undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await pool.query("DELETE FROM workspace_members WHERE user_id = ANY($1)", [
		Object.values(ids),
	]);
	await dropCollabWorkspaces(BASE);
	await pool.query("DELETE FROM users WHERE id = ANY($1)", [
		Object.values(ids),
	]);
});

describe.skipIf(!process.env.RUN_INTEGRATION)("comment notifications", () => {
	it("notifies mentions, earlier commenters and assignees once each", async () => {
		const cardId = await insertCard(fx.workspaceId, fx.columnId, "Launch");
		await comment(cardId, ids.carol, "first thoughts");
		await comment(cardId, ids.dave, "agree");
		await comment(cardId, ids.gone, "I was here");
		await pool.query(
			"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
			[fx.workspaceId, ids.gone],
		);
		await comment(cardId, fx.member.id, "my own earlier note");
		await pool.query(
			"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2), ($1, $3)",
			[cardId, ids.erin, ids.dave],
		);
		const long = `@Carol. @${fx.outsider.username} @gone ${"x".repeat(300)}`;
		const id = await comment(cardId, fx.member.id, long);
		emit(cardId, id, long);

		await vi.waitFor(async () => expect(await rows(cardId)).toHaveLength(3));
		expect(await rows(cardId)).toEqual([
			{
				user_id: ids.carol,
				type: "mentioned",
				title: "Alice mentioned you on 'Launch'",
				body: long.slice(0, 200),
				card_id: cardId,
			},
			{
				user_id: ids.dave,
				type: "replied",
				title: "Alice replied on 'Launch'",
				body: long.slice(0, 200),
				card_id: cardId,
			},
			{
				user_id: ids.erin,
				type: "commented",
				title: "Alice commented on 'Launch'",
				body: long.slice(0, 200),
				card_id: cardId,
			},
		]);
		expect(push).toHaveBeenCalledTimes(3);
		expect(push).toHaveBeenCalledWith(
			ids.carol,
			fx.workspaceId,
			expect.objectContaining({ type: "mentioned" }),
		);
	});

	it("creates nothing once the service is torn down", async () => {
		teardown?.();
		teardown = undefined;
		const cardId = await insertCard(fx.workspaceId, fx.columnId, "Launch");
		const id = await comment(cardId, fx.member.id, "@carol hi");
		emit(cardId, id, "@carol hi");
		await new Promise((r) => setTimeout(r, 150));
		expect(await rows(cardId)).toEqual([]);
		expect(push).not.toHaveBeenCalled();
	});
});
