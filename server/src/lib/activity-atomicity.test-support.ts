import type request from "supertest";
import { vi } from "vitest";
import type { db } from "../db/kysely.js";
import { pool } from "../db/pool.js";
import * as routeHelpers from "./helpers.js";

type Assert<T extends true> = T;

/** Fails `make typecheck` when `recordActivity` accepts `db` again. */
export type RecordActivityRejectsDb = Assert<
	typeof db extends Parameters<typeof routeHelpers.recordActivity>[0]
		? false
		: true
>;

/** Writes the activity row for real, then fails, so only a rollback removes it. */
export function failAfterActivity() {
	const original = routeHelpers.recordActivity;
	return vi
		.spyOn(routeHelpers, "recordActivity")
		.mockImplementationOnce(async (...args) => {
			await original(...args);
			throw new Error("injected failure after activity");
		});
}

/** Resolves once some backend waits for a lock that `holderPid` holds. */
export async function waitUntilBlockedBy(holderPid: number): Promise<void> {
	const deadline = Date.now() + 5000;
	while (Date.now() < deadline) {
		const { rows } = await pool.query(
			"SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) LIMIT 1",
			[holderPid],
		);
		if (rows.length > 0) return;
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	throw new Error("no backend waited for the lock holder");
}

/** Runs `sql` in a transaction, `start` until it waits, then commits. */
export async function during(
	sql: [string, unknown[]][],
	start: () => Promise<request.Response>,
	{ after = [] as [string, unknown[]][], waits = true } = {},
) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		const { rows } = await client.query("SELECT pg_backend_pid() AS pid");
		for (const [text, params] of sql) await client.query(text, params);
		const pending = start();
		if (waits) await waitUntilBlockedBy(rows[0].pid);
		else await new Promise((resolve) => setTimeout(resolve, 150));
		for (const [text, params] of after) await client.query(text, params);
		await client.query("COMMIT");
		return await pending;
	} finally {
		await client.query("ROLLBACK").catch(() => undefined);
		client.release();
	}
}
