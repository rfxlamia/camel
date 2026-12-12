import assert from "node:assert/strict";
import test from "node:test";
import { collabDates } from "./ui-screenshots-collab.mjs";

// The timeline shows two weeks from the Monday of the browser's today
// (client/src/features/tracker/TrackerTimelinePanel.tsx), so every seeded
// date has to land in that window, whatever weekday the run happens on.
const DAY_MS = 86_400_000;
const toUtc = (date) => Date.parse(`${date}T00:00:00Z`);

for (const today of [
	"2026-12-07", // Monday
	"2026-12-09",
	"2026-12-12", // Saturday
	"2026-12-13", // Sunday
	"2026-12-31", // year end
]) {
	test(`collabDates keeps every date in the visible window when today is ${today}`, () => {
		const { monday, items, milestones } = collabDates(today);
		assert.equal(new Date(toUtc(monday)).getUTCDay(), 1, "monday is a Monday");
		const first = toUtc(monday);
		const last = first + 13 * DAY_MS;
		assert.ok(toUtc(today) >= first && toUtc(today) <= last);
		const inWindow = (d) => toUtc(d) >= first && toUtc(d) <= last;
		assert.ok(items.length >= 3);
		assert.ok(milestones.length >= 2);
		for (const item of items) {
			assert.ok(inWindow(item.startDate), item.startDate);
			assert.ok(inWindow(item.endDate), item.endDate);
			assert.ok(item.startDate <= item.endDate);
		}
		for (const milestone of milestones) {
			assert.ok(inWindow(milestone.startDate), milestone.startDate);
			assert.ok(inWindow(milestone.endDate), milestone.endDate);
			assert.ok(milestone.startDate <= milestone.endDate);
		}
	});
}
