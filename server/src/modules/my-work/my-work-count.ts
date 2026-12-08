import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import { selectWorkItemRows } from "../../lib/work-item-response.js";
import { statusGroupExpression } from "./my-work-query.js";

/** Counts assignments directly, independently of list pagination and filters. */
export async function countAssignedActiveTasks(
	executor: DBExecutor,
	userId: number,
): Promise<number> {
	const row = await selectWorkItemRows(executor)
		.clearSelect()
		.innerJoin("card_assignees as ca", "ca.card_id", "c.id")
		.innerJoin("workspace_members as wm", "wm.workspace_id", "c.workspace_id")
		.where("ca.user_id", "=", userId)
		.where("wm.user_id", "=", userId)
		.where("c.deleted_at", "is", null)
		.where("c.key_number", "is not", null)
		.where(sql<boolean>`${statusGroupExpression()} NOT IN (2,3)`)
		.select(sql<string>`count(*)`.as("count"))
		.executeTakeFirstOrThrow();
	const count = Number(row.count);
	if (!Number.isSafeInteger(count) || count < 0)
		throw new Error("Invalid task count");
	return count;
}
