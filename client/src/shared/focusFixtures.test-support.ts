// Shared FocusSession builder for focus tests (FocusTimer, FocusEntryButton,
// FocusSessionContext, FocusPage). Lives in shared/ so page tests can import it
// without a deep import into features/focus (FM-RULE-4).
import type { FocusSession } from "../types";

export const FOCUS_RUNNING_SINCE = "2026-09-04T10:00:00.000Z";

export function makeFocusSession(
	overrides: Partial<FocusSession> = {},
): FocusSession {
	return {
		id: 1,
		state: "ready",
		accumulatedSeconds: 0,
		runningSince: null,
		version: 1,
		source: "board",
		taskId: 481,
		taskKey: "CA-42",
		returnPath: "/board/card/481",
		finishedAt: null,
		...overrides,
	};
}
