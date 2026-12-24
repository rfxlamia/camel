import { expect, vi } from "vitest";
import { pool } from "../db/pool.js";

type Barrier = "card_events" | "card_checklist_items" | "card_comments";

/** Resolves once `count` backends of this database wait for a lock. */
const waiting = (count: number) =>
	vi.waitFor(
		async () => {
			const { rows } = await pool.query(
				`SELECT count(*)::int AS n FROM pg_stat_activity
				 WHERE datname = current_database() AND wait_event_type = 'Lock'`,
			);
			expect(rows[0].n).toBe(count);
		},
		{ timeout: 4000 },
	);

/**
 * Runs `write` until it waits to insert into `barrier`, starts `other`, and
 * lets both go on once `other` waits too. A write that holds its card but not
 * yet the workspace then deadlocks with an `other` that locks them in turn.
 * `barrier` must be the write's first insert that references the workspace.
 */
export async function raceAt<A, B>(
	barrier: Barrier,
	write: () => PromiseLike<A>,
	other: () => PromiseLike<B>,
): Promise<[A, B]> {
	const holder = await pool.connect();
	const started: Promise<unknown>[] = [];
	try {
		await holder.query("BEGIN");
		await holder.query(`LOCK TABLE ${barrier} IN SHARE ROW EXCLUSIVE MODE`);
		started.push(Promise.resolve(write()));
		await waiting(1);
		started.push(Promise.resolve(other()));
		await waiting(2);
	} finally {
		await holder.query("ROLLBACK").catch(() => undefined);
		holder.release();
		await Promise.allSettled(started);
	}
	return Promise.all(started) as Promise<[A, B]>;
}
