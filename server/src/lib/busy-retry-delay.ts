const RETRY_DELAY_MS = 50;

/** The pause between attempts while another transaction holds a task row. */
export function busyRetryDelay(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
}
