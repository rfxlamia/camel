import { sql } from "kysely";
import { firstColumnForSlot } from "../core/column-status-map.js";
import { checkWipLimit } from "../core/wip.js";
import type { DBExecutor } from "../db/kysely.js";
import { isArchivedWork } from "./archived-projects.js";
import { getHumanColumns } from "./helpers.js";

export const NO_BACKLOG_MESSAGE = "No Backlog column is configured";
/** The selected Backlog changed role while waiting for its lock (#420). */
export const BACKLOG_CHANGED_MESSAGE = "The Backlog column changed. Try again.";
export const WIP_FULL_MESSAGE = "WIP limit reached for Backlog";

export function backlogConflictMessage(
	kind: "missing" | "changed" | "full",
): string {
	if (kind === "changed") return BACKLOG_CHANGED_MESSAGE;
	return kind === "full" ? WIP_FULL_MESSAGE : NO_BACKLOG_MESSAGE;
}

/** Call after workspace and metadata locks, in the transaction that inserts the task. */
export async function lockTaskBacklog(
	trx: DBExecutor,
	workspaceId: number,
	{
		enforceWip = true,
		projectId = null,
	}: { enforceWip?: boolean; projectId?: number | null } = {},
) {
	const columns = await getHumanColumns(trx, workspaceId, projectId);
	const id = firstColumnForSlot(columns, "backlog");
	if (id === undefined) return { kind: "missing" } as const;
	const column = await trx
		.selectFrom("columns")
		.select(["id", "wip_limit", "is_signable", "signable_assignee_id"])
		.where("workspace_id", "=", workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.where("id", "=", id)
		.where("is_done", "=", false)
		.where("status_role", "=", "backlog")
		.forUpdate()
		.executeTakeFirst();
	if (!column) return { kind: "changed" } as const;
	if (enforceWip && column.wip_limit !== null) {
		const { n } = await trx
			.selectFrom("cards")
			.select(sql<number>`count(*)::int`.as("n"))
			.where("workspace_id", "=", workspaceId)
			.where("column_id", "=", id)
			.where("item_type", "=", "task")
			.where(sql<boolean>`NOT ${isArchivedWork("cards")}`)
			.where("deleted_at", "is", null)
			.executeTakeFirstOrThrow();
		if (
			!checkWipLimit({
				currentCount: n,
				wipLimit: column.wip_limit,
				isSameColumn: false,
			}).allowed
		)
			return { kind: "full" } as const;
	}
	return { kind: "ready", column } as const;
}

export async function validateSignableAssignee(
	trx: DBExecutor,
	workspaceId: number,
	column: { is_signable: boolean; signable_assignee_id: number | null },
	fieldErrors: Record<string, string>,
): Promise<void> {
	if (!column.is_signable || column.signable_assignee_id == null) return;
	const member = await trx
		.selectFrom("workspace_members")
		.select("user_id")
		.where("workspace_id", "=", workspaceId)
		.where("user_id", "=", column.signable_assignee_id)
		.executeTakeFirst();
	if (!member) {
		fieldErrors.columnId =
			"column signable assignee must be a member of this workspace";
	}
}
