// #476: reopening one completed Task or Epic above work that is about to open.
import { sql } from "kysely";
import type { AuthUser } from "../auth.js";
import { applyBoardCardStatusChange } from "../core/board-card-status-change.js";
import { applyTrackerItemStatusChange } from "../core/tracker-item-status-change.js";
import type { DBTransaction } from "../db/kysely.js";
import type { CompletedAncestor } from "./completed-ancestors.js";
import {
	recordEpicActivity,
	statusIdForEpicState,
	statusIdOfSlot,
} from "./epic-state.js";

export type ReopenActor = { workspaceId: number; actor: AuthUser };

export type ReopenedAncestor = CompletedAncestor & {
	placed: boolean;
	moved: boolean;
	addedSignableAssignee?: number;
};

/** The ancestor cannot be reopened; the change must roll back. */
export class ReopenRefused extends Error {
	constructor(readonly body: { error: string; code: string; reason?: string }) {
		super(body.code);
	}
}

export async function reopenTask(
	trx: DBTransaction,
	{ workspaceId, actor }: ReopenActor,
	task: CompletedAncestor,
	placed: boolean,
): Promise<ReopenedAncestor> {
	const change = { workspaceId, actor, version: task.version };
	const inProgress = await statusIdOfSlot(trx, workspaceId, "in_progress");
	if (!placed) {
		const result = await applyTrackerItemStatusChange(trx, {
			...change,
			trackerItemId: task.id,
			targetStatusId: inProgress,
		});
		if (result.kind !== "ok") throw new Error(`reopen task: ${result.kind}`);
		return { ...task, placed, moved: false };
	}
	let result = await applyBoardCardStatusChange(trx, {
		...change,
		cardId: task.id,
		targetStatusId: inProgress,
	});
	if (result.kind === "unmappable") {
		result = await applyBoardCardStatusChange(trx, {
			...change,
			cardId: task.id,
			targetStatusId: await statusIdOfSlot(trx, workspaceId, "backlog"),
		});
	}
	if (result.kind === "unmappable") {
		throw new ReopenRefused({
			error: `${task.key} cannot be reopened: the board has no In Progress or Backlog column.`,
			code: "status_column_unmappable",
		});
	}
	if (result.kind === "wip") {
		throw new ReopenRefused({
			error: `${task.key} cannot be reopened: its column is at the WIP limit.`,
			code: "wip_limit_reached",
			reason: result.reason,
		});
	}
	if (result.kind !== "ok") throw new Error(`reopen task: ${result.kind}`);
	return {
		...task,
		placed,
		moved: result.moved,
		addedSignableAssignee: result.addedSignableAssignee,
	};
}

export async function reopenEpic(
	trx: DBTransaction,
	{ workspaceId, actor }: ReopenActor,
	epic: CompletedAncestor,
	projectId: number,
): Promise<ReopenedAncestor> {
	await trx
		.updateTable("cards")
		.set({
			status_id: await statusIdForEpicState(trx, workspaceId, "in_progress"),
			// Reopened, so it is no longer completed (#633).
			completed_on: null,
			completion_reason: null,
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", epic.id)
		.execute();
	await recordEpicActivity(
		trx,
		actor,
		workspaceId,
		"tracker_epic_updated",
		{ ...epic, projectId },
		{ changed: ["state"], from: "done", to: "in_progress", reopened: true },
	);
	return { ...epic, placed: false, moved: false };
}
