import { cleanupExpiredSessions } from "../auth.js";
import { pruneWebhookDeliveries } from "../modules/github/index.js";
import {
	initNotificationService,
	startDueDateScheduler,
	startSprintChangeNotices,
} from "../modules/notifications/index.js";
import { startTrashPurge, type TrashPurge } from "../modules/tracker/index.js";
import { initRealtime } from "../realtime.js";

const SESSION_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

let cleanupInterval: ReturnType<typeof setInterval> | undefined;
let dueDateSchedulerInterval: ReturnType<typeof setInterval> | undefined;
let sprintChangesInterval: ReturnType<typeof setInterval> | undefined;
let trashPurge: TrashPurge | undefined;

async function dailyCleanup(): Promise<void> {
	await cleanupExpiredSessions();
	await pruneWebhookDeliveries();
}

/**
 * Starts schedulers, the notification listeners and the Redis subscriber.
 * `BACKGROUND_JOBS=off` starts none of them (maintenance mode); any other
 * value, or unset, starts all. HTTP/SSE are unaffected.
 */
export async function startBackgroundJobs(): Promise<void> {
	if (process.env["BACKGROUND_JOBS"] === "off") return;

	await initRealtime();
	initNotificationService();
	dueDateSchedulerInterval = startDueDateScheduler();
	sprintChangesInterval = startSprintChangeNotices();
	// Off unless TRASH_PURGE says otherwise. Not awaited: startup does not wait.
	trashPurge = startTrashPurge();

	// Clean up expired sessions and old GitHub delivery ids on startup, then
	// every 24 hours. Neither throws.
	await dailyCleanup();
	cleanupInterval = setInterval(dailyCleanup, SESSION_CLEANUP_INTERVAL_MS);
}

/**
 * Clears the timers owned by this module that shutdown used to clear. Resolves
 * once a running purge has ended, which it does before its next batch.
 */
export function stopBackgroundJobs(): Promise<void> {
	if (cleanupInterval) clearInterval(cleanupInterval);
	if (dueDateSchedulerInterval) clearInterval(dueDateSchedulerInterval);
	if (sprintChangesInterval) clearInterval(sprintChangesInterval);
	cleanupInterval = undefined;
	dueDateSchedulerInterval = undefined;
	sprintChangesInterval = undefined;
	const stopped = trashPurge?.stop() ?? Promise.resolve();
	trashPurge = undefined;
	return stopped;
}
