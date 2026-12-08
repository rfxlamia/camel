import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import { statusGroupExpression } from "./my-work-query.js";

/** Counts assignments directly, independently of list pagination and filters. */
export async function countAssignedActiveTasks(
	executor: DBExecutor,
	userId: number,
): Promise<number> {
	const row = await executor
		.selectFrom("cards as c")
		.innerJoin("card_assignees as ca", "ca.card_id", "c.id")
		.innerJoin("workspace_members as wm", "wm.workspace_id", "c.workspace_id")
		.leftJoin("tracker_vocabularies as st", (join) =>
			join.onRef("st.id", "=", "c.status_id").on("st.kind", "=", "status"),
		)
		.where("ca.user_id", "=", userId)
		.where("wm.user_id", "=", userId)
		.where("c.deleted_at", "is", null)
		.where(sql<boolean>`${statusGroupExpression()} NOT IN (2,3)`)
		.select(sql<string>`count(*)`.as("count"))
		.executeTakeFirstOrThrow();
	const count = Number(row.count);
	if (!Number.isSafeInteger(count) || count < 0)
		throw new Error("Invalid task count");
	return count;
}
