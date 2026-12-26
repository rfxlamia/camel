import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { removedRequirement } from "../../core/required-columns.js";
import { type DBExecutor, db } from "../../db/kysely.js";
import { allowArchivedWrites } from "../../lib/archived-projects.js";
import { getSiblingColumns } from "../../lib/effective-workflow.js";
import { type getHumanColumns, recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import {
	applyCardRemaps,
	loadRemapPlan,
	type RemapCardEvent,
} from "./column-remap-cards.js";
import { RETURNING_COLUMNS } from "./column-returning.js";
import { type ColumnRefusal, columnRefusal } from "./column-rights.js";

export type ColumnPatchFields = {
	title?: string;
	wip_limit?: number | null;
	policy?: string;
	is_done?: boolean;
	is_signable?: boolean;
	signable_assignee_id?: number | null;
	color?: string | null;
	status_role?: "backlog" | "todo" | "in_progress";
};

type ColumnRow = {
	id: number;
	title: string;
	position: number;
	wip_limit: number | null;
	policy: string;
	is_done: boolean;
	is_signable: boolean;
	signable_assignee_id: number | null;
	color: string | null;
	status_role: "backlog" | "todo" | "in_progress";
};

/** The change would leave the workflow without a Backlog or a Done column. */
type RequiredColumnRefusal = { kind: "required_column"; error: string };

export type IsDoneRemapResult =
	| ColumnRefusal
	| RequiredColumnRefusal
	| {
			kind: "ok";
			updated: ColumnRow;
			cardEvents: RemapCardEvent[];
	  };

/**
 * Apply a column patch that can change card status (`isDone` and/or
 * `statusRole`, #284) and remap live cards in the same transaction.
 */
export function updateColumnWithStatusRemap(input: {
	workspaceId: number;
	columnId: number;
	isDone?: boolean;
	patchFields: ColumnPatchFields;
	actor: AuthUser;
	role: string;
}): Promise<IsDoneRemapResult> {
	return db.transaction().execute(async (trx) => {
		await trx
			.selectFrom("workspaces")
			.select("id")
			.where("id", "=", input.workspaceId)
			.forUpdate()
			.executeTakeFirstOrThrow();

		await setSprintLogActor(trx, input.actor);
		const workflow = await getSiblingColumns(
			trx,
			input.workspaceId,
			input.columnId,
		);
		if (!workflow) return { kind: "not_found", error: "column not found" };
		const { owner, columns: beforeColumns } = workflow;
		const denied = await columnRefusal(
			trx,
			input.workspaceId,
			{ id: input.actor.id, role: input.role },
			owner,
		);
		if (denied) return denied;
		const refusal = removedRequirement(
			beforeColumns,
			patchedColumns(beforeColumns, input),
			input.columnId,
		);
		if (refusal) return { kind: "required_column", error: refusal };

		if (owner === null) await allowArchivedWrites(trx);
		await clearPreviousDoneColumn(trx, input, owner);
		const updated = await updateDoneColumn(trx, input);
		const plan = await loadRemapPlan(
			trx,
			input.workspaceId,
			owner,
			beforeColumns,
		);
		const cardEvents = await applyCardRemaps(trx, input, plan);

		await recordActivity(trx, input.actor, input.workspaceId, "update", {
			payload: {
				columnId: input.columnId,
				columnTitle: updated.title,
				...(input.isDone !== undefined && { isDone: input.isDone }),
				...(input.patchFields.status_role !== undefined && {
					statusRole: input.patchFields.status_role,
				}),
				isSignable: updated.is_signable,
				signableAssigneeId: updated.signable_assignee_id,
				color: updated.color,
			},
		});

		return { kind: "ok", updated, cardEvents };
	});
}

/** The columns as the patch leaves them; only one of them is Done. */
function patchedColumns(
	columns: Awaited<ReturnType<typeof getHumanColumns>>,
	input: { columnId: number; isDone?: boolean; patchFields: ColumnPatchFields },
) {
	return columns.map((column) => {
		if (column.id === input.columnId) {
			return { ...column, ...input.patchFields };
		}
		return input.isDone === true ? { ...column, is_done: false } : column;
	});
}

async function clearPreviousDoneColumn(
	trx: DBExecutor,
	input: { workspaceId: number; columnId: number; isDone?: boolean },
	owner: number | null,
) {
	if (input.isDone !== true) return;
	await trx
		.updateTable("columns")
		.set({ is_done: false })
		.where("workspace_id", "=", input.workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.where(sql<boolean>`project_id IS NOT DISTINCT FROM ${owner}`)
		.where("id", "!=", input.columnId)
		.where("is_done", "=", true)
		.execute();
}

async function updateDoneColumn(
	trx: DBExecutor,
	input: {
		workspaceId: number;
		columnId: number;
		patchFields: ColumnPatchFields;
	},
): Promise<ColumnRow> {
	// patchFields already carries is_done and status_role when they were sent.
	return trx
		.updateTable("columns")
		.set(input.patchFields)
		.where("id", "=", input.columnId)
		.where("workspace_id", "=", input.workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.returning(RETURNING_COLUMNS)
		.executeTakeFirstOrThrow();
}
