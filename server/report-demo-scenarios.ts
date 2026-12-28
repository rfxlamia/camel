import assert from "node:assert/strict";
import { db } from "./src/db/kysely.js";
import type { Movements } from "./src/modules/tracker/tracker-sprint-burndown.js";
import { sprintBurndown } from "./src/modules/tracker/tracker-sprint-burndown-read.js";

type Day = [
	added: number,
	reopened: number,
	completed: number,
	removed: number,
	canceled: number,
	remaining: number,
];
export const launch: Day[] = [
	[5, 0, 3, 0, 0, 12],
	[0, 2, 0, 1, 2, 11],
	[3, 0, 3, 0, 0, 11],
	[0, 0, 0, 0, 0, 11],
	[1, 1, 5, 1, 0, 7],
];
const pilot: Day[] = Array.from({ length: 30 }, (_, i) =>
	i === 1 ? [1, 1, 1, 1, 1, 28] : [0, 0, 1, 0, 0, 29 - i],
);
const quiet: Day[] = [
	[0, 0, 0, 0, 0, 2],
	[0, 0, 0, 0, 0, 2],
];
export const sizing: Day[] = [
	[0, 0, 1, 0, 0, 4],
	[1, 1, 1, 1, 1, 3],
	[0, 0, 3, 0, 0, 0],
];
export const scenarios = [
	{ title: "Pilot acceptance", offset: -39, count: 30, days: pilot },
	{ title: "Vendor review", offset: -9, count: 2, days: quiet },
	{ title: "Checkout estimates", offset: -7, count: 5, days: sizing },
	{ title: "Launch readiness", offset: -4, count: 10, days: launch },
];

export async function verify(projectId: number, workspaceId: number) {
	const sprints = await db
		.selectFrom("tracker_sprints")
		.select(["id", "name"])
		.where("project_id", "=", projectId)
		.execute();
	assert.equal(sprints.length, scenarios.length);
	for (const { title, days } of scenarios) {
		const sprint = sprints.find((s) => s.name === title);
		assert(sprint);
		const report = await sprintBurndown(workspaceId, sprint.id);
		assert(report);
		for (const [i, expected] of days.entries()) {
			const movement: Movements = report.days[i].tasks;
			assert.deepEqual(
				[
					movement.added,
					movement.reopened,
					movement.completed,
					movement.removed,
					movement.canceled,
					movement.remaining,
				],
				expected,
			);
		}
		if (days === sizing) {
			assert.equal(report.unit, "time");
			assert.deepEqual(
				report.days.map((day) => day.minutes?.remaining),
				[240, 180, 0],
			);
			assert.equal(report.days[1].minutes?.reestimated, 60);
		}
		let remaining = report.start.remaining;
		let minutes = report.start.minutes ?? 0;
		for (const day of report.days) {
			const change = (m: Movements) =>
				m.added +
				m.reopened -
				m.completed -
				m.canceled -
				m.removed +
				m.reestimated;
			remaining += change(day.tasks);
			assert.equal(day.tasks.remaining, remaining);
			if (day.minutes) {
				minutes += change(day.minutes);
				assert.equal(day.minutes.remaining, minutes);
			}
		}
		console.log(
			title,
			report.days.length,
			report.unit,
			report.days.map((d) => d.minutes?.remaining ?? d.tasks.remaining),
		);
	}
}
