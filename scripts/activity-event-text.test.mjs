import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { describeEvent } from "../client/src/features/board/describeEvent.ts";

// #526: the Activity page and the Dashboard describe every event type that the
// server can send them. A type without a text of its own reads "changed a card".
const helpers = readFileSync(
	new URL("../server/src/lib/helpers.ts", import.meta.url),
	"utf8",
);
const written = [
	...(helpers
		.match(/function recordActivity\([\s\S]*?eventType:([\s\S]*?),\n/)?.[1]
		.matchAll(/"(\w+)"/g) ?? []),
].map(([, type]) => type);

// GET /activity leaves these out: excludeTrackerEvents and focus_session.
const inFeed = written.filter(
	(type) => !type.startsWith("tracker_") && type !== "focus_session",
);
const text = (type) =>
	describeEvent({ type, cardTitle: null, fromColumn: null, toColumn: null });

test("reads the event types that the server writes", () => {
	for (const type of ["create", "tracker_sprint_started"])
		assert.ok(written.includes(type), type);
	// The last one: the whole list was read.
	assert.equal(written.at(-1), "github_repo_disconnected");
});

for (const type of inFeed) {
	test(`the feed has a text for ${type}`, () => {
		assert.notEqual(text(type), text("a type nobody writes"));
	});
}
