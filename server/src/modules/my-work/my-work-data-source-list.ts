import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import { notArchived } from "../../lib/archived-projects.js";
import { selectWorkItemRows } from "../../lib/work-item-response.js";
import {
	buildSearchPattern,
	sourceCursorPredicate,
	sourceOrderExpressions,
	sourceQueryLimit,
	sourceSearchPredicate,
} from "./my-work-query.js";
import type {
	MyWorkBoardRow,
	MyWorkCandidate,
	MyWorkSourceQueryInput,
	MyWorkTrackerRow,
	MyWorkWorkspace,
} from "./my-work-types.js";

export async function listAuthorizedMyWorkspaces(
	executor: DBExecutor,
	userId: number,
): Promise<MyWorkWorkspace[]> {
	const rows = await executor
		.selectFrom("workspace_members as wm")
		.innerJoin("workspaces as w", "w.id", "wm.workspace_id")
		.leftJoin("workspace_settings as ws", "ws.workspace_id", "w.id")
		.select(["w.id", "w.name", "ws.timezone"])
		.where("wm.user_id", "=", userId)
		.orderBy("w.id", "asc")
		.execute();
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		timezone: row.timezone ?? null,
	}));
}

/**
 * The caller's assigned card ids are read once as an init plan, so cards are
 * fetched by primary key. A semi-join/EXISTS lets the planner rescan
 * card_assignees per candidate row when column_id statistics are stale
 * (e.g. right after column-less rows are first created or migrated).
 */
function assignedToUser(userId: number) {
	return sql<boolean>`c.id = ANY(ARRAY(
		SELECT "me_ca"."card_id" FROM "card_assignees" AS "me_ca" WHERE "me_ca"."user_id" = ${userId}
	))`;
}

function buildRowsQuery(executor: DBExecutor, input: MyWorkSourceQueryInput) {
	const order = sourceOrderExpressions(input);
	let query = selectWorkItemRows(executor)
		.select("c.workspace_id")

		.where("c.workspace_id", "in", [...input.workspaceIds])
		.where("c.deleted_at", "is", null)
		.where("c.key_number", "is not", null)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("workspace_members as auth_wm")
					.select("auth_wm.workspace_id")
					.whereRef("auth_wm.workspace_id", "=", "c.workspace_id")
					.where("auth_wm.user_id", "=", input.userId),
			),
		)
		.where(assignedToUser(input.userId))
		.where(notArchived);
	if (input.source)
		query = query.where(
			"c.column_id",
			input.source === "board" ? "is not" : "is",
			null,
		);
	if (input.workspaceId !== undefined) {
		query = query.where("c.workspace_id", "=", input.workspaceId);
	}
	if (input.scope === "active") {
		query = query.where(sql<boolean>`${order.group} NOT IN (2, 3)`);
	}
	if (input.scope === "all" && input.q) {
		query = query.where(
			sourceSearchPredicate(input, buildSearchPattern(input.q)),
		);
	}
	return { query, order };
}

export async function listMyWorkRows(
	executor: DBExecutor,
	input: MyWorkSourceQueryInput,
): Promise<MyWorkCandidate[]> {
	const { query: baseQuery, order } = buildRowsQuery(executor, input);
	const cursorPredicate = sourceCursorPredicate(input.cursor, order);
	const query = cursorPredicate ? baseQuery.where(cursorPredicate) : baseQuery;
	const rows = await query
		.orderBy(order.group, "asc")
		.orderBy(order.overdueRank, "asc")
		.orderBy(order.dueNullRank, "asc")
		.orderBy(order.dueDate, "asc")
		.orderBy(order.updatedAt, "desc")
		.orderBy(order.workspaceId, "asc")
		.orderBy(order.keyNumber, "asc")
		.orderBy(order.id, "asc")
		.limit(sourceQueryLimit(input))
		.execute();
	return rows.map((row) =>
		row.column_id == null
			? {
					source: "tracker",
					row: { ...row, position: row.plan_position } as MyWorkTrackerRow,
				}
			: { source: "board", row: row as MyWorkBoardRow },
	);
}
