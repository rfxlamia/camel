import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import {
	effectiveProjectId,
	effectiveSprintId,
} from "../../lib/work-item-subtasks.js";
import type { EffortPart } from "./effort.js";
import { dueDate, openRows, openWorkRows } from "./workload-query.js";

/**
 * Joins the live project and current sprint of each row, and selects what
 * places its effort in time.
 */
export function withPlanning(rows: ReturnType<typeof openWorkRows>) {
	return rows
		.leftJoin("tracker_projects as tp", (join) =>
			join
				.on(sql<boolean>`tp.id = ${effectiveProjectId}`)
				.on("tp.deleted_at", "is", null),
		)
		.leftJoin("tracker_sprints as sp", (join) =>
			join.on(sql<boolean>`sp.id = ${effectiveSprintId}`),
		)
		.select([
			sql<number | null>`sp.id`.as("sprint_id"),
			// Estimates are live only in a live project that uses them.
			sql<boolean>`COALESCE(tp.time_estimates_enabled, false)`.as(
				"estimates_on",
			),
			sql<string | null>`c.start_date::text`.as("start_date"),
			dueDate.as("due_date"),
			sql<string | null>`sp.start_date::text`.as("sprint_start"),
			sql<string | null>`sp.end_date::text`.as("sprint_end"),
		]);
}

/** Open work joined to each member's own estimate of it. */
function withEstimates(executor: DBExecutor, workspaceId: number) {
	return withPlanning(openWorkRows(executor, workspaceId))
		.innerJoin("card_assignees as ca", "ca.card_id", "c.id")
		.innerJoin("workspace_members as wm", (join) =>
			join
				.onRef("wm.user_id", "=", "ca.user_id")
				.onRef("wm.workspace_id", "=", "c.workspace_id"),
		)
		.leftJoin("card_time_estimates as e", (join) =>
			join
				.onRef("e.card_id", "=", "c.id")
				.onRef("e.user_id", "=", "ca.user_id"),
		)
		.select([
			"ca.user_id",
			"c.id as item_id",
			sql<number>`COALESCE(c.parent_id, c.id)`.as("task_id"),
			"e.minutes",
		]);
}

/** Open Tasks that add up their Subtasks. */
function bySubtasks(executor: DBExecutor, workspaceId: number) {
	return openRows(executor, workspaceId)
		.where("c.time_source", "=", "subtasks")
		.select("c.id");
}

/**
 * Whether the parts of this card itself count: an open Task that counts its
 * assignees, or an open Subtask of an open Task that adds up its Subtasks.
 */
export async function ownPartsCount(
	executor: DBExecutor,
	workspaceId: number,
	cardId: number,
): Promise<boolean> {
	const row = await openWorkRows(executor, workspaceId)
		.where("c.id", "=", cardId)
		.where((eb) =>
			eb.or([
				eb.and([
					eb("c.item_type", "=", "task"),
					eb("c.time_source", "=", "assignees"),
				]),
				eb.and([
					eb("c.item_type", "=", "subtask"),
					eb("c.parent_id", "in", bySubtasks(executor, workspaceId)),
				]),
			]),
		)
		.select("c.id")
		.executeTakeFirst();
	return row !== undefined;
}

/**
 * Every member's open items with their own estimate of each. A Task counts its
 * assignees' parts or its Subtasks, never both (#410).
 */
export async function loadEffortParts(
	executor: DBExecutor,
	workspaceId: number,
): Promise<EffortPart[]> {
	const [tasks, subtasks, empty] = await Promise.all([
		withEstimates(executor, workspaceId)
			.where("c.item_type", "=", "task")
			.where("c.time_source", "=", "assignees")
			.execute(),
		withEstimates(executor, workspaceId)
			.where("c.item_type", "=", "subtask")
			.where("c.parent_id", "in", bySubtasks(executor, workspaceId))
			.execute(),
		// Nothing to add up yet: one unknown for each assignee of the Task.
		withEstimates(executor, workspaceId)
			.where("c.item_type", "=", "task")
			.where("c.time_source", "=", "subtasks")
			.where(
				sql<boolean>`NOT EXISTS (
					SELECT 1 FROM cards AS sub
					LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
					WHERE sub.parent_id = c.id AND sub.deleted_at IS NULL
						AND sub_st.category IS DISTINCT FROM 'canceled')`,
			)
			.execute(),
	]);
	return [
		...tasks,
		...subtasks,
		// The Task's own parts are kept but do not count.
		...empty.map((row) => ({ ...row, minutes: null })),
	].map((row) => ({
		userId: row.user_id,
		itemId: row.item_id,
		taskId: row.task_id,
		sprintId: row.sprint_id,
		minutes: row.estimates_on ? row.minutes : null,
		startDate: row.start_date,
		dueDate: row.due_date,
		sprintStartDate: row.sprint_start,
		sprintEndDate: row.sprint_end,
	}));
}
