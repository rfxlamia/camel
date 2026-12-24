// #409: tells managers who added Tasks to a running sprint or took them out.
// It reads the sprint's log, which the database writes for every path, so no
// path that changes a Task has to know about this.
import { sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import { logger } from "../../lib/logger.js";
import { sprintNoticeRecipients } from "./sprint-recipients.js";
import { pushNotificationToUser, pushNotificationUpdate } from "./sse.js";

const TYPE = "sprint_changed";
const INTERVAL_MS = 5_000;

type Change = { sprint_id: number; actor_id: number };
type Notice = { row: Record<string, unknown>; isNew: boolean };

const tasks = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;

/** "5 tasks added, 1 removed"; the first part names what is counted. */
export function describeChanges(added: number, removed: number): string {
	if (added === 0) return `${tasks(removed)} removed`;
	return `${tasks(added)} added${removed > 0 ? `, ${removed} removed` : ""}`;
}

/**
 * One recipient's unread notification about this sprint and actor, new or
 * updated. It counts the changes since it was made, from the log.
 */
async function notify(
	trx: DBTransaction,
	change: Change,
	userId: number,
	project: { id: number; workspaceId: number; name: string },
	names: { actor: string; sprint: string },
	/** When the changes were taken, as text: a Date has no microseconds. */
	takenAt: string,
): Promise<Notice> {
	const unread = await trx
		.selectFrom("notifications")
		.select("id")
		.where("user_id", "=", userId)
		.where("sprint_id", "=", change.sprint_id)
		.where("actor_id", "=", change.actor_id)
		.where("type", "=", TYPE)
		.where("read_at", "is", null)
		.orderBy("id", "desc")
		.limit(1)
		// Nobody can read it before the new numbers are in.
		.forUpdate()
		.executeTakeFirst();
	const { id } =
		unread ??
		(await trx
			.insertInto("notifications")
			.values({
				user_id: userId,
				workspace_id: project.workspaceId,
				type: TYPE,
				title: "",
				body: project.name,
				sprint_id: change.sprint_id,
				project_id: project.id,
				actor_id: change.actor_id,
				created_at: sql`${takenAt}::timestamptz`,
			})
			.returning("id")
			.executeTakeFirstOrThrow());
	const counts = await trx
		.selectFrom("notifications as n")
		.innerJoin("tracker_sprint_events as e", (join) =>
			join
				.onRef("e.sprint_id", "=", "n.sprint_id")
				.onRef("e.actor_id", "=", "n.actor_id")
				.onRef("e.noticed_at", ">=", "n.created_at"),
		)
		.select([
			sql<number>`(count(*) FILTER (WHERE e.kind = 'added'))::int`.as("added"),
			sql<number>`(count(*) FILTER (WHERE e.kind = 'removed'))::int`.as(
				"removed",
			),
		])
		.where("n.id", "=", id)
		.executeTakeFirstOrThrow();
	const row = await trx
		.updateTable("notifications")
		.set({
			title: `${names.actor} changed ${names.sprint}: ${describeChanges(counts.added, counts.removed)}`,
		})
		.where("id", "=", id)
		.returningAll()
		.executeTakeFirstOrThrow();
	return { row, isNew: !unread };
}

async function handle(trx: DBTransaction, change: Change): Promise<Notice[]> {
	// Give way to whoever holds the workspace, before PostgreSQL sees a deadlock.
	await sql`SET LOCAL lock_timeout = '500ms'`.execute(trx);
	// Another server process may be at it. Taken in a statement of its own, so
	// that the next one sees what that process did, and has a later time.
	const lock = await sql<{ mine: boolean }>`
		SELECT pg_try_advisory_xact_lock(
			hashtextextended('sprint-changes:' || ${change.sprint_id}::text, 0)
		) AS mine`.execute(trx);
	if (!lock.rows[0].mine) return [];
	const [taken] = await trx
		.updateTable("tracker_sprint_events")
		.set({ noticed_at: sql`statement_timestamp()` })
		.where("sprint_id", "=", change.sprint_id)
		.where("actor_id", "=", change.actor_id)
		.where("kind", "in", ["added", "removed"])
		.where("noticed_at", "is", null)
		.returning(sql<string>`noticed_at::text`.as("at"))
		.execute();
	if (!taken) return [];
	const about = await trx
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.innerJoin("users as u", (join) => join.on("u.id", "=", change.actor_id))
		.select([
			"s.name",
			"p.name as project_name",
			"p.id",
			"p.workspace_id",
			"u.display_name",
		])
		.where("s.id", "=", change.sprint_id)
		.where("p.deleted_at", "is", null)
		.executeTakeFirst();
	if (!about) return [];
	const project = {
		id: about.id,
		workspaceId: about.workspace_id,
		name: about.project_name,
	};
	const notices: Notice[] = [];
	for (const userId of await sprintNoticeRecipients(trx, project)) {
		if (userId === change.actor_id) continue;
		notices.push(
			await notify(
				trx,
				change,
				userId,
				project,
				{ actor: about.display_name, sprint: about.name },
				taken.at,
			),
		);
	}
	return notices;
}

/** Handles every change since the last run. One that fails waits for the next. */
export async function sendSprintChangeNotices(): Promise<void> {
	let changes: Change[];
	try {
		changes = (await db
			.selectFrom("tracker_sprint_events")
			.select(["sprint_id", "actor_id"])
			.where("noticed_at", "is", null)
			.where("kind", "in", ["added", "removed"])
			.where("actor_id", "is not", null)
			.groupBy(["sprint_id", "actor_id"])
			.orderBy(sql`min(id)`)
			.execute()) as Change[];
	} catch (err) {
		logger.error({ err }, "Failed to read sprint changes");
		return;
	}
	for (const change of changes) {
		try {
			const notices = await db
				.transaction()
				.execute((trx) => handle(trx, change));
			for (const { row, isNew } of notices) {
				const push = isNew ? pushNotificationToUser : pushNotificationUpdate;
				push(row.user_id as number, row.workspace_id as number, row);
			}
		} catch (err) {
			logger.error(
				{ err, sprintId: change.sprint_id },
				"Failed to notify about sprint changes",
			);
		}
	}
}

export function startSprintChangeNotices(): ReturnType<typeof setInterval> {
	return setInterval(() => void sendSprintChangeNotices(), INTERVAL_MS);
}
