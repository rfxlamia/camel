import { busyRetryDelay } from "./busy-retry-delay.js";

/** The 409 body for `{ kind: "busy" }`. */
export const TASKS_BUSY = {
	error: "Someone else is changing this task. Try again.",
	code: "tasks_busy",
};

const MAX_ATTEMPTS = 20;
/** `lock_not_available` and `deadlock_detected`; both rolled everything back. */
const RETRYABLE = ["55P03", "40P01"];

/**
 * Runs a transaction again while another one holds a task row that it takes
 * with NOWAIT, or after a deadlock; `{ kind: "busy" }` when that goes on. The
 * attempt must only touch the database.
 */
export async function retryWhileBusy<T>(
	attempt: () => Promise<T>,
): Promise<T | { kind: "busy" }> {
	for (let count = 1; ; count++) {
		try {
			return await attempt();
		} catch (error) {
			const { code } = (error ?? {}) as { code?: string };
			if (!code || !RETRYABLE.includes(code)) throw error;
			if (count === MAX_ATTEMPTS) return { kind: "busy" };
			await busyRetryDelay();
		}
	}
}
