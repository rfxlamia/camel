import { busyRetryDelay } from "./busy-retry-delay.js";

/** The 409 body for `{ kind: "busy" }`. */
export const TASKS_BUSY = {
	error: "Someone else is changing this task. Try again.",
	code: "tasks_busy",
};

const MAX_ATTEMPTS = 20;
const LOCK_NOT_AVAILABLE = "55P03";

/**
 * Runs a transaction that takes a task row with NOWAIT, again while another
 * transaction holds it; `{ kind: "busy" }` when it stays held.
 */
export async function retryWhileBusy<T>(
	attempt: () => Promise<T>,
): Promise<T | { kind: "busy" }> {
	for (let count = 1; ; count++) {
		try {
			return await attempt();
		} catch (error) {
			if ((error as { code?: string }).code !== LOCK_NOT_AVAILABLE) throw error;
			if (count === MAX_ATTEMPTS) return { kind: "busy" };
			await busyRetryDelay();
		}
	}
}
