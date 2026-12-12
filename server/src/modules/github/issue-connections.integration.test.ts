// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issue-connections.integration.test.ts
// #269: a webhook's read of the connection holds it, so connecting another
// repo (or disconnecting) waits until the delivery has committed.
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

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { connectionsForRepo } from "./issue-connections.js";
import {
	cleanupIssueFixture,
	connectRepo,
	type IssueFixture,
	setupIssueFixture,
} from "./issue-test-fixture.js";

const WORKSPACE_ID = 7272; // Isolated from every other integration test.
const USER_ID = 72721;
let fx: IssueFixture;

/** Try to switch the connection's repo from another connection; resolves to the error code or "ok". */
async function trySwitchRepo(workspaceId: number): Promise<string> {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		await client.query("SET LOCAL lock_timeout = '300ms'");
		await client.query(
			"UPDATE github_repo_connections SET repo_id = repo_id + 1 WHERE workspace_id = $1",
			[workspaceId],
		);
		await client.query("ROLLBACK");
		return "ok";
	} catch (err) {
		await client.query("ROLLBACK").catch(() => {});
		return (err as { code?: string }).code ?? "unknown";
	} finally {
		client.release();
	}
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"connectionsForRepo locking (#269)",
	() => {
		beforeEach(async () => {
			fx = await setupIssueFixture(WORKSPACE_ID, USER_ID);
			await connectRepo(fx);
		});
		afterEach(() => cleanupIssueFixture(WORKSPACE_ID));
		afterAll(async () => {
			await cleanupIssueFixture(WORKSPACE_ID);
			await pool.end();
		});

		it("holds the connection until the delivery commits", async () => {
			let whileOpen = "";
			await db.transaction().execute(async (trx) => {
				const found = await connectionsForRepo(trx, fx.repoId);
				expect(found.map((c) => c.workspaceId)).toEqual([WORKSPACE_ID]);
				whileOpen = await trySwitchRepo(WORKSPACE_ID);
			});
			expect(whileOpen).toBe("55P03"); // lock_not_available
			expect(await trySwitchRepo(WORKSPACE_ID)).toBe("ok");
		});
	},
);
