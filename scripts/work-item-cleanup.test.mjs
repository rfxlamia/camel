import assert from "node:assert/strict";
import { test } from "node:test";
import { workItemDeletePath } from "./e2e/serial/work-item-cleanup.mjs";

test("serial cleanup deletes Board cards by id and column-less tasks by key", () => {
	const task = { id: 21, key: "WS-21" };
	assert.equal(workItemDeletePath({ ...task, columnId: 3 }), "/cards/21");
	assert.equal(
		workItemDeletePath({ ...task, columnId: null }),
		"/work-items/WS-21",
	);
});
