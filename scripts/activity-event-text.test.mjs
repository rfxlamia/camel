import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { describeEvent } from "../client/src/features/board/describeEvent.ts";

// #526: the Activity page and the Dashboard describe every event type that the
// server can send them. A type without a text of its own reads "changed a card".
const read = (path) =>
	readFileSync(new URL(`../server/src/${path}`, import.meta.url), "utf8");
const helpers = read("lib/helpers.ts");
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
	// From the start, the middle and the end of the list.
	for (const type of ["create", "comment_added", "github_repo_disconnected"])
		assert.ok(written.includes(type), type);
});

test("the feed still leaves out project, phase, Epic and sprint events", () => {
	const feed = read("modules/activity/activity.ts").match(
		/activityRouter\.get\("\/activity",[\s\S]*?\n\}\);/,
	)?.[0];
	assert.match(feed ?? "", /\.where\(excludeTrackerEvents\)/);
	assert.match(feed ?? "", /"<>", "focus_session"/);
});

for (const type of inFeed) {
	test(`the feed has a text for ${type}`, () => {
		assert.notEqual(text(type), text("a type nobody writes"));
	});
}
