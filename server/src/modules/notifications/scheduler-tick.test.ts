// #409, S6.6 and #410, E5.6: the server's minute tick also looks for sprint
// and estimate reminders.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { runSprintReminders, runEstimateReminders } = vi.hoisted(() => ({
	runSprintReminders: vi.fn().mockResolvedValue(undefined),
	runEstimateReminders: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./sprint-reminders.js", () => ({ runSprintReminders }));
vi.mock("./estimate-reminders.js", () => ({ runEstimateReminders }));

// The same tick reads the due dates; here there are none.
vi.mock("../../db/kysely.js", () => {
	const query: any = new Proxy(
		{},
		{
			get: (_target, name) =>
				name === "execute" ? async () => [] : () => query,
		},
	);
	return { db: query };
});

import { startDueDateScheduler } from "./scheduler.js";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

it.each([
	["sprint", runSprintReminders],
	["estimate", runEstimateReminders],
])("looks for %s reminders every minute", async (_kind, run) => {
	run.mockClear();
	const timer = startDueDateScheduler();
	try {
		await vi.advanceTimersByTimeAsync(59_999);
		expect(run).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(run).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(run).toHaveBeenCalledTimes(2);
	} finally {
		clearInterval(timer);
	}
});
