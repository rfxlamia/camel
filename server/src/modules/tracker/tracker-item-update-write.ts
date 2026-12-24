import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import {
	completedAtForTrackerCategory,
	getTrackerStatusCategory,
} from "../../core/tracker-item-status-change.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { syncTrackerItemAssignees } from "../../lib/tracker-assignees.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import {
	LINKED_MOVE_MESSAGE,
	leavesLinkedTasks,
} from "../../lib/work-item-dependencies.js";
import { taskEpicError } from "../../lib/work-item-epic.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { endOfBucketPosition } from "./tracker-item-create-queries.js";
import { syncTrackerItemLabels } from "./tracker-item-labels.js";
import { classifyWriteFailure } from "./tracker-item-merged-queries.js";
import type { ParsedTrackerUpdate } from "./tracker-item-update-parse.js";

export type TrackerUpdateWriteResult =
	| { kind: "not_found" }
	| { kind: "conflict" }
	| { kind: "refused"; error: string }
	| { kind: "ok" };

export type TrackerUpdateWriteInput = {
	workspaceId: number;
	actor: AuthUser;
	existing: {
		id: number;
		title: string;
		project_id: number | null;
		phase_id: number | null;
	};
	parsed: ParsedTrackerUpdate;
	statusId: number | undefined;
	version: number | undefined;
};

function changedFields(parsed: ParsedTrackerUpdate): string[] {
	const { setFields } = parsed;
	const schedule =
		setFields.start_date !== undefined || setFields.end_date !== undefined;
	return [
		setFields.title !== undefined && "title",
		setFields.description !== undefined && "description",
		setFields.status_id !== undefined && "status",
		setFields.priority_id !== undefined && "priority",
		setFields.project_id !== undefined && "project",
		setFields.phase_id !== undefined && "phase",
		setFields.epic_id !== undefined && "epic",
		schedule && "schedule",
		parsed.hasAssigneeIds && "assignees",
		parsed.hasLabelIds && "labels",
	].filter((field): field is string => typeof field === "string");
}

/** Derived columns: bucket move re-ranks at the end, status drives completed_at. */
async function derivedFields(
	trx: DBExecutor,
	input: TrackerUpdateWriteInput,
): Promise<Record<string, unknown>> {
	const { existing, parsed, workspaceId } = input;
	const derived: Record<string, unknown> = {};
	const pp = parsed.projectPhase;
	const projectId =
		pp?.projectId !== undefined ? pp.projectId : existing.project_id;
	const phaseId = pp?.phaseId !== undefined ? pp.phaseId : existing.phase_id;
	const bucketChanged =
		parsed.hasProjectPhase &&
		(projectId !== existing.project_id || phaseId !== existing.phase_id);
	if (bucketChanged) {
		derived.plan_position = await endOfBucketPosition(
			trx,
			workspaceId,
			projectId,
			phaseId,
		);
	}
	if (input.statusId !== undefined) {
		const category = await getTrackerStatusCategory(
			trx,
			workspaceId,
			input.statusId,
		);
		derived.completed_at = completedAtForTrackerCategory(category);
	}
	return derived;
}

/**
 * Why the item may not move to its new project or Epic. A stale or missing
 * row is left for the guarded UPDATE to classify.
 */
async function placementRefusal(
	trx: DBTransaction,
	input: TrackerUpdateWriteInput,
): Promise<string | null> {
	const { parsed, workspaceId, existing } = input;
	const epicId = parsed.setFields.epic_id as number | null | undefined;
	if (!parsed.hasProjectPhase && epicId === undefined) return null;
	// Project deletion locks the workspace before its cards.
	await shareWorkspaceLock(trx, workspaceId);
	const locked = await trx
		.selectFrom("cards")
		.select(["version", "project_id", "epic_id"])
		.where("id", "=", existing.id)
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("deleted_at", "is", null)
		.forNoKeyUpdate()
		.executeTakeFirst();
	if (!locked) return null;
	if (input.version !== undefined && input.version !== locked.version) {
		return null;
	}
	const projectId = parsed.projectPhase?.projectId;
	if (
		projectId !== undefined &&
		(await leavesLinkedTasks(trx, existing.id, projectId))
	) {
		return LINKED_MOVE_MESSAGE;
	}
	return taskEpicError(trx, workspaceId, locked, { epicId, projectId });
}

/**
 * One guarded UPDATE on the column-less cards row (version + updated_at always
 * advance), then junction sync and a single `tracker_item_updated` event.
 */
export async function writeTrackerUpdate(
	trx: DBTransaction,
	input: TrackerUpdateWriteInput,
): Promise<TrackerUpdateWriteResult> {
	const { existing, parsed, workspaceId, version } = input;
	await setSprintLogActor(trx, input.actor);
	const refusal = await placementRefusal(trx, input);
	if (refusal) return { kind: "refused", error: refusal };
	const set = { ...parsed.setFields, ...(await derivedFields(trx, input)) };
	const updated = await trx
		.updateTable("cards")
		.set({ ...set, version: sql`version + 1`, updated_at: sql`now()` })
		.where("id", "=", existing.id)
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("deleted_at", "is", null)
		.$if(version !== undefined, (qb) =>
			qb.where("version", "=", version as number),
		)
		.returning("id")
		.executeTakeFirst();
	if (!updated) {
		return { kind: await classifyWriteFailure(trx, workspaceId, existing.id) };
	}

	if (parsed.hasAssigneeIds && parsed.assigneeIds !== undefined) {
		await syncTrackerItemAssignees(trx, existing.id, parsed.assigneeIds);
	}
	if (parsed.hasLabelIds && parsed.labelIds !== undefined) {
		await syncTrackerItemLabels(trx, existing.id, parsed.labelIds);
	}
	await recordTrackerItemActivity(
		trx,
		input.actor,
		workspaceId,
		"tracker_item_updated",
		{
			cardId: existing.id,
			payload: {
				title:
					typeof parsed.setFields.title === "string"
						? parsed.setFields.title
						: existing.title,
				changed: changedFields(parsed),
			},
		},
	);
	return { kind: "ok" };
}
