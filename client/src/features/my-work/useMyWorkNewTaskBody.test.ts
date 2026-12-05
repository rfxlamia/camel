import { describe, expect, it } from "vitest";
import type { TrackerVocabulary } from "../tracker";
import { isDoneStatus } from "./useMyWorkNewTaskBody";

const status = (over: Partial<TrackerVocabulary>): TrackerVocabulary => ({
	id: 1,
	kind: "status",
	name: "S",
	position: 1,
	colour: "#888",
	...over,
});

describe("isDoneStatus", () => {
	it("treats completed and canceled categories as done", () => {
		expect(isDoneStatus(status({ category: "completed" }))).toBe(true);
		expect(isDoneStatus(status({ category: "canceled" }))).toBe(true);
		expect(isDoneStatus(status({ category: "started" }))).toBe(false);
		expect(isDoneStatus(status({ category: "backlog", slot: "done" }))).toBe(
			false,
		);
	});
	it("falls back to the slot when the category is null", () => {
		expect(isDoneStatus(status({ category: null, slot: "done" }))).toBe(true);
		expect(isDoneStatus(status({ category: null, slot: "canceled" }))).toBe(
			true,
		);
		expect(isDoneStatus(status({ category: null, slot: "todo" }))).toBe(false);
	});
	it("is not done when no status is chosen", () => {
		expect(isDoneStatus(undefined)).toBe(false);
	});
});
