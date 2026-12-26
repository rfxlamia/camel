// #409: on the day a sprint is planned to start or end, reminds the people who
// can start or end it. Nothing starts or ends by itself.
import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import { logger } from "../../lib/logger.js";
import { sprintNoticeRecipients } from "./sprint-recipients.js";
import { pushNotificationToUser } from "./sse.js";

/**
 * Live sprints whose start or end day began less than an hour ago, by the
 * workspace's calendar. The day's first moment is not 00:00 in every zone.
 */
const dueSprints = (now: Date) =>
	db
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.leftJoin("workspace_settings as ws", "ws.workspace_id", "p.workspace_id")
		.innerJoinLateral(
			sql<{ day: string }>`(SELECT (${now}::timestamptz
				AT TIME ZONE COALESCE(ws.timezone, 'UTC'))::date AS day)`.as("today"),
			(join) => join.onTrue(),
		)
		.select([
			"s.id",
			"s.name",
			"s.started_at",
			"p.id as project_id",
			"p.name as project_name",
			"p.workspace_id",
		])
		.where("s.deleted_at", "is", null)
		.where("s.ended_at", "is", null)
		.where("p.deleted_at", "is", null)
		.where("p.archived_at", "is", null)
		.where("p.sprints_enabled", "=", true)
		.where(
			sql<boolean>`today.day = CASE WHEN s.started_at IS NULL
				THEN s.start_date ELSE s.end_date END`,
		)
		.where(
			sql<boolean>`${now}::timestamptz < (today.day::timestamp
				AT TIME ZONE COALESCE(ws.timezone, 'UTC')) + interval '1 hour'`,
		)
		.orderBy("s.id")
		.execute();

type DueSprint = Awaited<ReturnType<typeof dueSprints>>[number];

async function remind(sprint: DueSprint, now: Date): Promise<void> {
	const what = sprint.started_at ? "end" : "start";
	const people = await sprintNoticeRecipients(db, {
		id: sprint.project_id,
		workspaceId: sprint.workspace_id,
	});
	for (const userId of people) {
		try {
			const row = await db
				.insertInto("notifications")
				.values({
					user_id: userId,
					workspace_id: sprint.workspace_id,
					type: "sprint_reminder",
					title: `${sprint.name} is planned to ${what} today`,
					body: sprint.project_name,
					sprint_id: sprint.id,
					project_id: sprint.project_id,
					created_at: now,
				})
				// A unique index keeps one a day per person and sprint.
				.onConflict((conflict) => conflict.doNothing())
				.returningAll()
				.executeTakeFirst();
			if (row) pushNotificationToUser(userId, sprint.workspace_id, row);
		} catch (err) {
			logger.error(
				{ err, sprintId: sprint.id, userId },
				"Failed to remind about a sprint",
			);
		}
	}
}

/** Runs every minute; a run that fails is made up for by the next one. */
export async function runSprintReminders(now = new Date()): Promise<void> {
	try {
		for (const sprint of await dueSprints(now)) {
			try {
				await remind(sprint, now);
			} catch (err) {
				logger.error(
					{ err, sprintId: sprint.id },
					"Failed to remind about a sprint",
				);
			}
		}
	} catch (err) {
		logger.error({ err }, "Failed to read the sprints of the day");
	}
}
