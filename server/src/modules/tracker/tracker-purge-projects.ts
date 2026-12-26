// #564: a project deleted 30 days ago loses its text for good, once its cards
// have. The rows stay, as those of cards do (#559); so do dates, sprint names and
// everything that figures and closed sprint results read.
import { type RawBuilder, sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import { logger } from "../../lib/logger.js";
import { TRASH_DAYS } from "./tracker-trash-read.js";

const BATCH = 50;
/** db/schema.sql repeats the literal in tracker_baseline_purged. */
const PURGED_PHASE = "Deleted phase";
const PURGED_PROJECT = "Deleted project";
const PURGED_MILESTONE = "Deleted milestone";

const cutoff = sql`now() - make_interval(days => ${TRASH_DAYS})`;
const hasContent = sql`c.workspace_id = p.workspace_id
	AND c.delete_group = p.delete_group AND c.purged_at IS NULL`;
/** Cards the same run would not purge first. */
const staysWithContent = sql`(c.deleted_at IS NULL OR c.deleted_at > ${cutoff}
	OR EXISTS (SELECT 1 FROM columns AS col
		WHERE col.id = c.column_id AND col.board_id IS NOT NULL))`;

/** What Trash no longer lists, with no card left that it could come back with. */
const selectDueProjects = (dbExec: DBTransaction, dryRun: boolean) =>
	dbExec
		.selectFrom("tracker_projects as p")
		.where(sql<boolean>`p.deleted_at <= ${cutoff}`)
		.where("p.purged_at", "is", null)
		.where(
			sql<boolean>`NOT EXISTS (SELECT 1 FROM cards AS c
				WHERE ${hasContent}${dryRun ? sql` AND ${staysWithContent}` : sql``})`,
		);

const idArray = (ids: number[]) => sql`ANY(${ids}::int[])`;

const NAMING_ENTRIES = [
	"tracker_project_created",
	"tracker_project_updated",
	"tracker_project_deleted",
	"tracker_project_archived",
	"tracker_project_unarchived",
	"tracker_project_restored",
	"tracker_phase_created",
	"tracker_phase_updated",
	"tracker_phase_deleted",
	"tracker_phase_completed",
	"tracker_phase_reopened",
	"tracker_milestone_created",
	"tracker_milestone_deleted",
];
const TEXT_KEYS = [
	"name",
	"fromName",
	"title",
	"description",
	"icon",
	"reason",
];

/** The rows that hold text of these projects; the dry run counts the same. */
const PLACES = {
	activityEntries: {
		table: sql`card_events`,
		set: sql`payload = t.payload - ${TEXT_KEYS}::text[]`,
		where: (ids: number[]) => sql`
			t.workspace_id IN
				(SELECT workspace_id FROM tracker_projects WHERE id = ${idArray(ids)})
			AND t.event_type = ANY(${NAMING_ENTRIES}::text[])
			AND t.payload->>'projectId' = ANY(${ids}::int[]::text[])
			AND t.payload ?| ${TEXT_KEYS}::text[]`,
	},
	// The body of a sprint's notification names the project.
	notifications: {
		table: sql`notifications`,
		set: sql`body = NULL`,
		where: (ids: number[]) => sql`t.project_id = ${idArray(ids)}
			AND t.card_id IS NULL AND t.body IS NOT NULL`,
	},
	phases: {
		table: sql`tracker_phases`,
		set: sql`name = ${PURGED_PHASE}, subtitle = '', completion_reason = NULL,
			deleted_at = COALESCE(t.deleted_at,
				(SELECT deleted_at FROM tracker_projects WHERE id = t.project_id))`,
		where: (ids: number[]) => sql`t.project_id = ${idArray(ids)}`,
	},
	milestones: {
		table: sql`tracker_milestones`,
		set: sql`name = ${PURGED_MILESTONE}`,
		where: (ids: number[]) => sql`t.project_id = ${idArray(ids)}`,
	},
	sprintGoals: {
		table: sql`tracker_sprints`,
		set: sql`goal = ''`,
		where: (ids: number[]) =>
			sql`t.project_id = ${idArray(ids)} AND t.goal <> ''`,
	},
	columnPolicies: {
		table: sql`columns`,
		set: sql`policy = ''`,
		where: (ids: number[]) =>
			sql`t.project_id = ${idArray(ids)} AND t.policy <> ''`,
	},
	// Last: the table accepts it only once the projects are marked as purged, and
	// only where it changes a name.
	baselines: {
		table: sql`tracker_baselines`,
		set: sql`snapshot = tracker_baseline_purged(t.snapshot)`,
		where: (ids: number[]) => sql`t.project_id = ${idArray(ids)}
			AND EXISTS (
				SELECT 1 FROM jsonb_array_elements(t.snapshot->'phases') AS s(phase)
				JOIN tracker_phases AS ph ON ph.id = (s.phase->>'id')::int
				WHERE ph.project_id = ${idArray(ids)}
					AND s.phase->>'name' <> ${PURGED_PHASE})`,
	},
} satisfies Record<
	string,
	{
		table: RawBuilder<unknown>;
		set: RawBuilder<unknown>;
		where: (ids: number[]) => RawBuilder<unknown>;
	}
>;

/** One batch in one transaction. A project that a restore holds is left. */
function purgeBatch(): Promise<number> {
	return db.transaction().execute(async (trx) => {
		await sql`SET LOCAL lock_timeout = '2s'`.execute(trx);
		const due = await selectDueProjects(trx, false)
			.select("p.id")
			.orderBy("p.deleted_at")
			.orderBy("p.id")
			.limit(BATCH)
			.forNoKeyUpdate("p")
			.skipLocked()
			.execute();
		const ids = due.map((row) => row.id);
		if (ids.length === 0) return 0;
		await trx
			.updateTable("tracker_projects")
			.set({
				name: PURGED_PROJECT,
				description: "",
				icon: null,
				purged_at: sql`now()`,
			})
			.where("id", "in", ids)
			.execute();
		for (const { table, set, where } of Object.values(PLACES)) {
			await sql`UPDATE ${table} AS t SET ${set} WHERE ${where(ids)}`.execute(
				trx,
			);
		}
		return ids.length;
	});
}

/**
 * Runs after the cards. A failure is reported beside what the run already did;
 * the next run tries again.
 */
export async function purgeProjects(
	shouldStop: () => boolean,
): Promise<{ projectsPurged: number; projectsFailed: boolean }> {
	let projectsPurged = 0;
	try {
		while (!shouldStop()) {
			const batch = await purgeBatch();
			if (batch === 0) break;
			projectsPurged += batch;
		}
	} catch (error) {
		// The code only: a driver's message can quote what it was writing.
		const { code } = error as NodeJS.ErrnoException;
		logger.error({ code }, "trash purge: projects failed");
		return { projectsPurged, projectsFailed: true };
	}
	return { projectsPurged, projectsFailed: false };
}

type Counts = Record<"due" | "neverListed" | keyof typeof PLACES, number>;

/** What `purgeProjects` would change; nothing when the run would stop first. */
export async function countDueProjects(
	trx: DBTransaction,
	stops: boolean,
): Promise<Counts> {
	const due = stops
		? []
		: await selectDueProjects(trx, true)
				.select(["p.id", "p.delete_group"])
				.execute();
	const ids = due.map((row) => row.id);
	const counts: Partial<Counts> = {
		due: due.length,
		// Deleted before #564: they were never an entry of Trash.
		neverListed: due.filter((row) => row.delete_group === null).length,
	};
	for (const [place, { table, where }] of Object.entries(PLACES)) {
		const { rows } = await sql<{ n: number }>`
			SELECT count(*)::int AS n FROM ${table} AS t WHERE ${where(ids)}`.execute(
			trx,
		);
		counts[place as keyof typeof PLACES] = rows[0]!.n;
	}
	return counts as Counts;
}
