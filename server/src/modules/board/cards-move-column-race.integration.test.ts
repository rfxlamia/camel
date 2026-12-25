// #497: a card move and a change of its destination column must not deadlock.
// Requires a running PostgreSQL instance. Gated behind RUN_INTEGRATION=1.
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import "dotenv/config";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	addCard,
	app,
	insertColumns,
	installDatabaseHooks,
	pool,
	readCard,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

const { retryDelay } = vi.hoisted(() => ({ retryDelay: vi.fn() }));

vi.mock("../../lib/busy-retry-delay.js", () => ({
	busyRetryDelay: retryDelay,
}));

installDatabaseHooks();

const at = (path: string) => `/api/workspaces/${WORKSPACE_ID}${path}`;

/** Resolves once `count` backends of this database wait for a lock. */
const waiting = (count: number) =>
	vi.waitFor(async () => {
		const { rows } = await pool.query(
			`SELECT count(*)::int AS n FROM pg_stat_activity
			 WHERE datname = current_database() AND wait_event_type = 'Lock'`,
		);
		expect(rows[0].n).toBe(count);
	});

const start = (pending: PromiseLike<request.Response>) =>
	Promise.resolve(pending.then((res) => res.status));

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"a card move while its destination column changes (#497)",
	() => {
		beforeEach(() => {
			retryDelay
				.mockReset()
				.mockImplementation(
					() => new Promise((resolve) => setTimeout(resolve, 50)),
				);
		});

		/**
		 * The move holds the destination column while it waits for a card there,
		 * so without the workspace lock first the change closes a lock cycle.
		 */
		async function moveDuring(
			change: (columnId: number) => PromiseLike<request.Response>,
			answers = [200, 204],
		) {
			const [todo, doing] = await insertColumns([
				{ title: "Todo", position: 1000, isDone: false },
				{ title: "Doing", position: 2000, isDone: false },
				{ title: "Done", position: 3000, isDone: true },
			]);
			const moved = await addCard(todo, "backlog");
			const sibling = await addCard(doing, "todo");
			const statuses: Promise<number>[] = [];
			const holder = await pool.connect();
			try {
				await holder.query("BEGIN");
				await holder.query("SELECT 1 FROM cards WHERE id = $1 FOR UPDATE", [
					sibling,
				]);
				statuses.push(
					start(
						request(app)
							.post(at(`/cards/${moved}/move`))
							.send({ toColumnId: doing, index: 0 }),
					),
				);
				await waiting(1);
				statuses.push(start(change(doing)));
				await waiting(2);
				await holder.query("COMMIT");
			} finally {
				await holder.query("ROLLBACK").catch(() => undefined);
				holder.release();
			}
			const [move, changed] = await Promise.all(statuses);
			expect({ move, changed }).toEqual({
				move: 200,
				changed: expect.toBeOneOf(answers),
			});
			// A deadlock that hits the move is retried, so its status hides it.
			expect(retryDelay).not.toHaveBeenCalled();
			return { moved, sibling, doing };
		}

		it.each([
			["statusRole", { statusRole: "in_progress" }, "in_progress"],
			["isDone", { isDone: true }, "done"],
		])("both succeed when %s remaps the column", async (_name, body, slot) => {
			const { moved, sibling, doing } = await moveDuring((columnId) =>
				request(app)
					.patch(at(`/columns/${columnId}`))
					.send(body),
			);
			for (const id of [moved, sibling]) {
				expect(await readCard(id)).toMatchObject({
					column_id: doing,
					status_id: await statusId(slot),
				});
			}
		});

		it("refuses the deletion when the card arrives after the preview (#472)", async () => {
			const { moved, sibling, doing } = await moveDuring(
				(columnId) => deleteColumnAndCards(app, at(`/columns/${columnId}`)),
				[409],
			);
			const { rows } = await pool.query(
				`SELECT id FROM cards
				 WHERE id = ANY($1) AND deleted_at IS NULL AND column_id = $2`,
				[[moved, sibling], doing],
			);
			expect(rows).toHaveLength(2);
		});
	},
);
