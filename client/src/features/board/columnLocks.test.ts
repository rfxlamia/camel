// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Column } from "../../types";
import {
	columnGaps,
	columnLocks,
	NEEDS_BACKLOG_MESSAGE,
	NEEDS_DONE_MESSAGE,
} from "./columnLocks";

const col = (id: number, statusRole: Column["statusRole"], isDone = false) =>
	({ id, statusRole, isDone }) as Column;

const inbox = col(1, "backlog");
const doing = col(2, "in_progress");
const done = col(3, "backlog", true);

describe("columnLocks", () => {
	it("locks the only Backlog and Done, but never their current status", () => {
		const locks = columnLocks([inbox, doing, done]);
		expect(locks.get(1)?.delete).toBe(NEEDS_BACKLOG_MESSAGE);
		expect(Object.keys(locks.get(1)!.slots)).toEqual([
			"todo",
			"in_progress",
			"done",
		]);
		expect(locks.get(3)?.delete).toBe(NEEDS_DONE_MESSAGE);
		expect(Object.keys(locks.get(3)!.slots)).toEqual([
			"backlog",
			"todo",
			"in_progress",
		]);
		expect(locks.has(2)).toBe(false);
	});

	it("locks nothing while there are two of each", () => {
		const columns = [inbox, col(4, "backlog"), done, col(5, "todo", true)];
		expect(columnLocks(columns).size).toBe(0);
	});

	it("names the columns that can fill a gap", () => {
		expect(columnGaps([inbox, done])).toEqual({ backlog: null, done: null });
		expect(columnGaps([doing, done])).toEqual({
			backlog: [doing],
			done: null,
		});
		// The only Backlog cannot become Done.
		expect(columnGaps([inbox, doing]).done).toEqual([doing]);
		expect(columnGaps([doing])).toEqual({ backlog: [doing], done: [doing] });
	});
});
