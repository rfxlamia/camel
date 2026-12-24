// #409, S6.6: the server's minute tick also looks for sprint reminders.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { runSprintReminders } = vi.hoisted(() => ({
	runSprintReminders: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./sprint-reminders.js", () => ({ runSprintReminders }));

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

it("looks for sprint reminders every minute", async () => {
	const timer = startDueDateScheduler();
	try {
		await vi.advanceTimersByTimeAsync(59_999);
		expect(runSprintReminders).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(runSprintReminders).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(runSprintReminders).toHaveBeenCalledTimes(2);
	} finally {
		clearInterval(timer);
	}
});
