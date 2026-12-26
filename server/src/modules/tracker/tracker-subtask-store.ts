// #476: a Subtask is a `cards` row under one Task of the same workspace.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { allocateCardIdentity } from "../../core/allocate-card-identity.js";
import { POSITION_GAP } from "../../core/position.js";
import { formatKey } from "../../core/tracker-key.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import {
	type AncestorOutcome,
	type ConfirmedAncestors,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { addCardAssignee } from "../../lib/card-assignees.js";
import { recordActivity } from "../../lib/helpers.js";
import {
	BACKLOG_CHANGED_MESSAGE,
	backlogConflictMessage,
	lockTaskBacklog,
	validateSignableAssignee,
} from "../../lib/task-create-backlog.js";
import {
	findWorkItemByKeyNumber,
	hydrateWorkItems,
	type MergedWorkItemRow,
	selectWorkItemRows,
} from "../../lib/work-item-response.js";
import {
	resolveWorkItemByKey,
	workspacePrefix,
} from "./tracker-item-route-helpers.js";

type Item = Record<string, unknown>;
type ParentRefusal = { kind: "not_found" | "is_subtask" };

/** The live Task with this key. Epics and agent-board cards are not found. */
async function findParent(
	dbExec: DBExecutor,
	workspaceId: number,
	keyNumber: number,
): Promise<
	{ kind: "ok"; id: number; projectId: number | null } | ParentRefusal
> {
	const row = await findWorkItemByKeyNumber(dbExec, workspaceId, keyNumber);
	if (!row) return { kind: "not_found" };
	return row.parent_id === null
		? { kind: "ok", id: row.id, projectId: row.project_id }
		: { kind: "is_subtask" };
}

export async function listSubtasks(
	workspaceId: number,
	parentKeyNumber: number,
): Promise<{ kind: "ok"; subtasks: Item[] } | ParentRefusal> {
	const parent = await findParent(db, workspaceId, parentKeyNumber);
	if (parent.kind !== "ok") return parent;
	const rows = await selectWorkItemRows(db)
		.where("c.workspace_id", "=", workspaceId)
		.where("c.parent_id", "=", parent.id)
		.where("c.deleted_at", "is", null)
		.orderBy("c.key_number")
		.execute();
	const prefix = (await workspacePrefix(db, workspaceId))!;
	return {
		kind: "ok",
		subtasks: await hydrateWorkItems(db, rows as MergedWorkItemRow[], prefix),
	};
}

type CreateInput = {
	actor: AuthUser;
	workspaceId: number;
	parentKeyNumber: number;
	title: string;
};

export type CreateSubtaskResult =
	| ParentRefusal
	| { kind: "conflict" | "invalid"; error: string }
	| { kind: "ok"; id: number; parentId: number; item: Item };

/**
 * The column is locked before the parent, and the parent only when it is free:
 * a card move locks its card, the column and then the column's other cards, so
 * waiting for the parent while holding the column could deadlock with it.
 * `runWithAncestors` has already locked the workspace.
 */
async function createInTransaction(
	trx: DBTransaction,
	input: CreateInput,
): Promise<CreateSubtaskResult> {
	const { actor, workspaceId, parentKeyNumber, title } = input;
	const parent = await findParent(trx, workspaceId, parentKeyNumber);
	if (parent.kind !== "ok") return parent;
	const backlog = await lockTaskBacklog(trx, workspaceId, {
		enforceWip: false,
		projectId: parent.projectId,
	});
	if (backlog.kind !== "ready") {
		return { kind: "conflict", error: backlogConflictMessage(backlog.kind) };
	}
	const { column } = backlog;
	const fieldErrors: Record<string, string> = {};
	await validateSignableAssignee(trx, workspaceId, column, fieldErrors);
	if (fieldErrors.columnId) {
		return { kind: "invalid", error: fieldErrors.columnId };
	}
	const locked = await trx
		.selectFrom("cards")
		.select("project_id")
		.where("id", "=", parent.id)
		.where("deleted_at", "is", null)
		.forShare()
		.noWait()
		.executeTakeFirst();
	if (!locked) return { kind: "not_found" };
	// The Backlog was chosen for the project the Task had a moment ago (#472).
	if (locked.project_id !== parent.projectId) {
		return { kind: "conflict", error: BACKLOG_CHANGED_MESSAGE };
	}

	const { keyNumber, statusId } = await allocateCardIdentity(trx, {
		workspaceId,
		columnId: column.id,
	});
	const { id } = await trx
		.insertInto("cards")
		.values({
			item_type: "subtask",
			parent_id: parent.id,
			workspace_id: workspaceId,
			key_number: keyNumber,
			title,
			status_id: statusId,
			column_id: column.id,
			position: sql<number>`COALESCE((SELECT MAX(position) FROM cards WHERE column_id = ${column.id} AND deleted_at IS NULL), 0) + ${POSITION_GAP}`,
			updated_at: sql`now()`,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	if (column.is_signable && column.signable_assignee_id !== null) {
		await addCardAssignee(trx, id, column.signable_assignee_id);
	}
	const prefix = (await workspacePrefix(trx, workspaceId))!;
	await recordActivity(trx, actor, workspaceId, "create", {
		cardId: id,
		toColumnId: column.id,
		payload: {
			cardTitle: title,
			key: formatKey(prefix, keyNumber),
			parentKey: formatKey(prefix, parentKeyNumber),
		},
	});
	const item = await resolveWorkItemByKey(trx, workspaceId, keyNumber, prefix);
	if (!item) throw new Error("created subtask could not be read");
	return { kind: "ok", id, parentId: parent.id, item };
}

export async function createSubtask(
	input: CreateInput & { reopenAncestors: ConfirmedAncestors },
): Promise<ParentRefusal | AncestorOutcome<CreateSubtaskResult>> {
	const { workspaceId, actor, parentKeyNumber, reopenAncestors } = input;
	const parent = await findParent(db, workspaceId, parentKeyNumber);
	if (parent.kind !== "ok") return parent;
	return runWithAncestors({
		workspaceId,
		actor,
		subject: { parentId: parent.id },
		confirmed: reopenAncestors,
		work: (trx) => createInTransaction(trx, input),
		succeeded: (created) => created.kind === "ok",
	});
}
