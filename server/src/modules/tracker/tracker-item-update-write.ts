import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import {
	completedAtForTrackerCategory,
	getTrackerStatusCategory,
} from "../../core/tracker-item-status-change.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import type { ColumnChoices, MappingCard } from "../../lib/column-mapping.js";
import {
	type ProjectMove,
	settleTaskPlacement,
} from "../../lib/project-move.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { syncTrackerItemAssignees } from "../../lib/tracker-assignees.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { parseProjectPhase } from "../../lib/tracker-item-parsers.js";
import { SUBTASK_PLACEMENT_MESSAGE } from "../../lib/work-item-subtasks.js";
import {
	applyColumnMapping,
	type MappedMoves,
	NO_MOVES,
} from "../board/index.js";
import { endOfBucketPosition } from "./tracker-item-create-queries.js";
import { syncTrackerItemLabels } from "./tracker-item-labels.js";
import { classifyWriteFailure } from "./tracker-item-merged-queries.js";
import type { ParsedTrackerUpdate } from "./tracker-item-update-parse.js";

export type TrackerUpdateWriteResult =
	| { kind: "not_found" }
	| { kind: "conflict" }
	| { kind: "refused"; error: string }
	| { kind: "move"; move: ProjectMove }
	/** `leftProject`: the Task moved out of a project (#478). */
	| { kind: "ok"; leftProject: boolean; mapped: MappedMoves };

export type TrackerUpdateWriteInput = {
	workspaceId: number;
	actor: AuthUser;
	existing: { id: number; title: string };
	parsed: ParsedTrackerUpdate;
	statusId: number | undefined;
	version: number | undefined;
	confirmMove: string | undefined;
	moveColumns: ColumnChoices;
	reopenAncestors: ConfirmedAncestors;
};

type SetFields = ParsedTrackerUpdate["setFields"];

function changedFields(
	parsed: ParsedTrackerUpdate,
	setFields: SetFields,
): string[] {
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

type Bucket = { project_id: number | null; phase_id: number | null };

/** Derived columns: bucket move re-ranks at the end, status drives completed_at. */
async function derivedFields(
	trx: DBExecutor,
	input: TrackerUpdateWriteInput,
	stored: Bucket | undefined,
): Promise<SetFields> {
	const { parsed, workspaceId } = input;
	const derived: SetFields = {};
	const { projectId = stored?.project_id, phaseId = stored?.phase_id } =
		parsed.projectPhase ?? {};
	if (
		stored &&
		projectId !== undefined &&
		phaseId !== undefined &&
		(projectId !== stored.project_id || phaseId !== stored.phase_id)
	) {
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

type Placement =
	/** `stored` is missing when the item is stale or gone: the guarded UPDATE
	 * says which. */
	| {
			stored?: Bucket;
			leftProject: boolean;
			clearsEpic: boolean;
			moves: MappingCard[];
	  }
	| { error: string }
	| { move: ProjectMove };

const UNSETTLED = { leftProject: false, clearsEpic: false, moves: [] };

/**
 * Whether the item may take its new project, phase and Epic, or the move that
 * still has to be confirmed (#478).
 */
async function resolvePlacement(
	trx: DBTransaction,
	input: TrackerUpdateWriteInput,
): Promise<Placement> {
	const { parsed, workspaceId, existing } = input;
	const epicId = parsed.setFields.epic_id as number | null | undefined;
	if (!parsed.projectPhase && epicId === undefined) {
		return UNSETTLED;
	}
	const locked = await trx
		.selectFrom("cards")
		.select(["id", "item_type", "version", "project_id", "phase_id", "epic_id"])
		.where("id", "=", existing.id)
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("deleted_at", "is", null)
		.where("item_type", "<>", "epic")
		.forNoKeyUpdate()
		.executeTakeFirst();
	if (!locked) return UNSETTLED;
	if (input.version !== undefined && input.version !== locked.version) {
		return UNSETTLED;
	}
	if (locked.item_type === "subtask") {
		return { error: SUBTASK_PLACEMENT_MESSAGE };
	}
	if (parsed.projectPhase) {
		// The body was checked before the lock; its project or phase may be gone.
		const target = await parseProjectPhase(
			parsed.projectPhase,
			workspaceId,
			trx,
		);
		if ("error" in target) return target;
	}
	const settled = await settleTaskPlacement(trx, {
		workspaceId,
		actor: input.actor,
		card: locked,
		projectId: parsed.projectPhase?.projectId,
		epicId,
		confirmed: input.confirmMove,
		columns: input.moveColumns,
	});
	return "clearsEpic" in settled ? { ...settled, stored: locked } : settled;
}

/**
 * One guarded UPDATE on the column-less cards row (version + updated_at always
 * advance), then junction sync and a single `tracker_item_updated` event.
 * `runWithAncestors` has already locked the workspace.
 */
export async function writeTrackerUpdate(
	trx: DBTransaction,
	input: TrackerUpdateWriteInput,
): Promise<TrackerUpdateWriteResult> {
	const { existing, parsed, workspaceId, version } = input;
	await setSprintLogActor(trx, input.actor);
	const placement = await resolvePlacement(trx, input);
	if ("error" in placement) return { kind: "refused", error: placement.error };
	if ("move" in placement) return { kind: "move", move: placement.move };
	// `parsed` stays as it is, because a busy transaction runs again.
	const setFields = {
		...parsed.setFields,
		...(placement.clearsEpic && { epic_id: null }),
	};
	const derived = await derivedFields(trx, input, placement.stored);
	const set = { ...setFields, ...derived };
	const updated = await trx
		.updateTable("cards")
		.set({ ...set, version: sql`version + 1`, updated_at: sql`now()` })
		.where("id", "=", existing.id)
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("deleted_at", "is", null)
		.where("item_type", "<>", "epic")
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
				changed: changedFields(parsed, setFields),
			},
		},
	);
	// Placed Subtasks of this Task may have a column the new project lacks.
	const mapped =
		placement.moves.length === 0
			? NO_MOVES
			: await applyColumnMapping(trx, {
					workspaceId,
					actor: input.actor,
					cards: placement.moves,
					confirmed: input.reopenAncestors,
					confirmation: "covered",
				});
	return { kind: "ok", leftProject: placement.leftProject, mapped };
}
