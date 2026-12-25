// #412: baselines of a project. The snapshot is read and written by one
// statement, so phases and Tasks are from the same moment.
import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export type BaselinePhase = {
	id: number;
	name: string;
	startDate: string | null;
	endDate: string | null;
};

export type BaselineTask = {
	id: number;
	key: string;
	title: string;
	phaseId: number | null;
	startDate: string | null;
	endDate: string | null;
	canceled: boolean;
};

type BaselineSnapshot = { phases: BaselinePhase[]; tasks: BaselineTask[] };

const SUMMARY_COLUMNS = ["id", "name", "saved_by_name", "created_at"] as const;

type SummaryRow = {
	id: number;
	name: string;
	saved_by_name: string;
	created_at: Date;
};

const toSummary = (row: SummaryRow) => ({
	id: row.id,
	name: row.name,
	createdAt: row.created_at.toISOString(),
	savedBy: row.saved_by_name,
});

/**
 * Saves the project's live phases and Tasks as they are now; `null` when the
 * project already has a baseline of this name. A Task's dates follow the
 * Timeline (`itemDates` on the client): a card with a column ends on its due
 * date, one without on its end date, and LEAST / GREATEST make a single date a
 * one-day span.
 */
export async function insertBaseline(
	dbExec: DBExecutor,
	input: {
		workspaceId: number;
		projectId: number;
		prefix: string;
		name: string;
		savedBy: string;
	},
) {
	const { workspaceId, projectId, prefix, name, savedBy } = input;
	const { rows } = await sql<SummaryRow>`
		INSERT INTO tracker_baselines (project_id, name, saved_by_name, snapshot)
		SELECT ${projectId}::int, ${name}::text, ${savedBy}::text, jsonb_build_object(
			'phases', (
				SELECT COALESCE(jsonb_agg(jsonb_build_object(
					'id', p.id,
					'name', p.name,
					'startDate', p.start_date::text,
					'endDate', p.end_date::text
				) ORDER BY p.position, p.id), '[]'::jsonb)
				FROM tracker_phases AS p
				WHERE p.project_id = ${projectId} AND p.deleted_at IS NULL
			),
			'tasks', (
				SELECT COALESCE(jsonb_agg(jsonb_build_object(
					'id', c.id,
					'key', ${prefix}::text || '-' || c.key_number,
					'title', c.title,
					'phaseId', c.phase_id,
					'startDate', LEAST(c.start_date, CASE WHEN c.column_id IS NULL
						THEN c.end_date ELSE c.due_date END)::text,
					'endDate', GREATEST(c.start_date, CASE WHEN c.column_id IS NULL
						THEN c.end_date ELSE c.due_date END)::text,
					'canceled', st.category IS NOT DISTINCT FROM 'canceled'
				) ORDER BY c.id), '[]'::jsonb)
				FROM cards AS c
				JOIN tracker_vocabularies AS st ON st.id = c.status_id
				LEFT JOIN columns AS col ON col.id = c.column_id
				WHERE c.workspace_id = ${workspaceId}
					AND c.project_id = ${projectId}
					AND c.item_type = 'task'
					AND c.deleted_at IS NULL
					AND c.key_number IS NOT NULL
					AND (c.column_id IS NULL OR col.board_id IS NULL)
			)
		)
		ON CONFLICT (project_id, lower(name)) DO NOTHING
		RETURNING id, name, saved_by_name, created_at
	`.execute(dbExec);
	return rows[0] ? toSummary(rows[0]) : null;
}

/** The project's baselines, newest first, without their snapshots. */
export async function listBaselines(dbExec: DBExecutor, projectId: number) {
	const rows = await dbExec
		.selectFrom("tracker_baselines")
		.select(SUMMARY_COLUMNS)
		.where("project_id", "=", projectId)
		.orderBy("id", "desc")
		.execute();
	return rows.map(toSummary);
}

/** One baseline of this project with its snapshot. */
export async function findBaseline(
	dbExec: DBExecutor,
	projectId: number,
	baselineId: number,
) {
	const row = await dbExec
		.selectFrom("tracker_baselines")
		.select([...SUMMARY_COLUMNS, "snapshot"])
		.where("project_id", "=", projectId)
		.where("id", "=", baselineId)
		.executeTakeFirst();
	if (!row) return null;
	return { ...toSummary(row), ...(row.snapshot as BaselineSnapshot) };
}
