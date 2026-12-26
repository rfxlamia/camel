// #559: when the purge runs. It is off unless the owner of a deployment says so
// with TRASH_PURGE: "dry-run" only counts, "on" purges at startup and hourly.
import { pool } from "../../db/pool.js";
import { logger } from "../../lib/logger.js";
import { purgeTrash } from "./tracker-purge.js";
import { dryRunPurge } from "./tracker-purge-dry-run.js";

const HOUR_MS = 60 * 60 * 1000;
const LOCK = "hashtextextended('trash-purge', 0)";

export type TrashPurge = {
	/** Starts no more work; resolves when a running purge has ended. */
	stop(): Promise<void>;
	/** Resolves when the current run has ended. */
	settled(): Promise<void>;
};

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;

/**
 * One run at a time across server processes: an advisory lock held on a
 * connection of its own, which is destroyed if it cannot give the lock back.
 */
async function alone(work: () => Promise<void>): Promise<void> {
	const client = await pool.connect();
	// Without a listener a lost connection would end the process.
	const onError = () => {
		// The query in flight reports the loss itself.
	};
	client.on("error", onError);
	let broken = false;
	try {
		const { rows } = await client.query(
			`SELECT pg_try_advisory_lock(${LOCK}) AS mine`,
		);
		if (!rows[0].mine) return;
		try {
			await work();
		} finally {
			try {
				await client.query(`SELECT pg_advisory_unlock(${LOCK})`);
			} catch (error) {
				broken = true;
				logger.error({ code: codeOf(error) }, "trash purge: unlock failed");
			}
		}
	} finally {
		client.removeListener("error", onError);
		client.release(broken);
	}
}

export function startTrashPurge(
	env: NodeJS.ProcessEnv = process.env,
	intervalMs = HOUR_MS,
): TrashPurge {
	const mode = env["TRASH_PURGE"];
	const acceptMissing = env["TRASH_PURGE_ACCEPT_MISSING_FILES"] === "true";
	let stopping = false;
	let running: Promise<void> | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;

	async function purge() {
		if (mode === "dry-run") {
			logger.info(await dryRunPurge(acceptMissing), "trash purge: dry run");
			return;
		}
		const result = await purgeTrash({
			acceptMissing,
			shouldStop: () => stopping,
		});
		if (result.stopped) logger.warn(result, "trash purge: run stopped");
		else if (result.projectsFailed)
			logger.warn(result, "trash purge: run finished without all projects");
		else logger.info(result, "trash purge: run finished");
	}

	function run() {
		if (running || stopping) return;
		// Codes only: a driver's message can quote what it was writing.
		running = alone(purge)
			.catch((error) => {
				logger.error({ code: codeOf(error) }, "trash purge: run failed");
			})
			.finally(() => {
				running = undefined;
			});
	}

	if (mode === "on" || mode === "dry-run") {
		run();
		if (mode === "on") timer = setInterval(run, intervalMs);
	} else if (mode) {
		logger.warn('trash purge: TRASH_PURGE is neither "on" nor "dry-run"; off');
	}

	const settled = () => running ?? Promise.resolve();
	return {
		stop() {
			stopping = true;
			if (timer) clearInterval(timer);
			return settled();
		},
		settled,
	};
}
