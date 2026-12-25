// The transaction behind `POST /work-items`.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { allocateCardIdentity } from "../../core/allocate-card-identity.js";
import { POSITION_GAP } from "../../core/position.js";
import { formatKey } from "../../core/tracker-key.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { extractIntegerIds } from "../../lib/integer-ids.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import {
	backlogConflictMessage,
	lockTaskBacklog,
	validateSignableAssignee,
} from "../../lib/task-create-backlog.js";
import { syncTrackerItemAssignees } from "../../lib/tracker-assignees.js";
import type { parseDateRange } from "../../lib/tracker-item-parsers.js";
import {
	type NormalizedTaskCreateMetadata,
	type TaskCreateFieldErrors,
	validateTaskCreateMetadata,
} from "../../lib/work-item-create-metadata.js";
import { lockTaskCreateReferences } from "../../lib/workspace-mutation-lock.js";
import {
	endOfBucketPosition,
	syncLabels,
} from "./tracker-item-create-queries.js";
import {
	type CreateSprint,
	resolveCreateSprint,
} from "./tracker-item-create-sprint.js";
import { resolveWorkItemByKey } from "./tracker-item-route-helpers.js";

function lockReferences(body: Record<string, unknown>, actorId: number) {
	return {
		actorId,
		assigneeIds: extractIntegerIds(body.assigneeIds),
		vocabularyIds: [
			body.statusId,
			body.priorityId,
			...extractIntegerIds(body.labelIds),
		].filter((id): id is number => Number.isInteger(id)),
		statusId: Number.isInteger(body.statusId)
			? (body.statusId as number)
			: undefined,
		priorityId: Number.isInteger(body.priorityId)
			? (body.priorityId as number)
			: undefined,
		projectId: Number.isInteger(body.projectId)
			? (body.projectId as number)
			: undefined,
		phaseId: Number.isInteger(body.phaseId)
			? (body.phaseId as number)
			: undefined,
	};
}

function mergeDateErrors(
	fieldErrors: TaskCreateFieldErrors & Record<string, string>,
	parsed: ReturnType<typeof parseDateRange>,
	body: Record<string, unknown>,
): void {
	if (!("error" in parsed)) return;
	const dateErrors = parsed.fieldErrors ?? {};
	for (const field of ["startDate", "endDate"] as const) {
		if (field in body) {
			fieldErrors[field] = dateErrors[field] ?? parsed.error;
		}
	}
}

function parsedDateValue(
	result: ReturnType<typeof parseDateRange>,
	field: "startDate" | "endDate",
): string | null {
	return "error" in result ? null : result[field];
}

export type CreateInput = {
	workspaceId: number;
	actor: AuthUser;
	body: Record<string, unknown>;
	title: string;
	description: string;
	prefix: string;
	dates: ReturnType<typeof parseDateRange>;
};

type CreatedResult = {
	kind: "created";
	id: number;
	item: Record<string, unknown>;
};

export type InvalidResult = {
	kind: "invalid";
	fieldErrors: TaskCreateFieldErrors & Record<string, string>;
};

export type ConflictResult = { kind: "conflict"; error: string; code?: string };

export type CreateTrackerItemResult =
	| CreatedResult
	| InvalidResult
	| ConflictResult;

async function validateCreate(
	trx: DBExecutor,
	input: CreateInput,
): Promise<NormalizedTaskCreateMetadata | InvalidResult> {
	await lockTaskCreateReferences(
		trx,
		input.workspaceId,
		lockReferences(input.body, input.actor.id),
	);
	const validation = await validateTaskCreateMetadata(
		trx,
		input.workspaceId,
		input.body,
	);
	const fieldErrors = {
		...validation.fieldErrors,
	} as TaskCreateFieldErrors & Record<string, string>;
	mergeDateErrors(fieldErrors, input.dates, input.body);
	if (Object.keys(fieldErrors).length > 0) {
		return { kind: "invalid", fieldErrors };
	}
	return validation.metadata;
}

async function insertTrackerItem(
	trx: DBTransaction,
	input: CreateInput,
	metadata: NormalizedTaskCreateMetadata,
	columnId: number,
	sprint: CreateSprint | null,
): Promise<{ id: number; keyNumber: number }> {
	const projectId = metadata.projectId ?? null;
	const phaseId = metadata.phaseId ?? null;
	const position = await endOfBucketPosition(
		trx,
		input.workspaceId,
		projectId,
		phaseId,
		true,
	);
	const { keyNumber, statusId } = await allocateCardIdentity(trx, {
		columnId,
		workspaceId: input.workspaceId,
	});
	const values: Record<string, unknown> = {
		workspace_id: input.workspaceId,
		key_number: keyNumber,
		title: input.title,
		description: input.description,
		status_id: statusId,
		priority_id: metadata.priorityId ?? null,
		project_id: projectId,
		phase_id: phaseId,
		epic_id: metadata.epicId ?? null,
		sprint_id: sprint?.id ?? null,
		sprint_position: sprint?.position ?? null,
		column_id: columnId,
		position: sql<number>`COALESCE((SELECT MAX(position) FROM cards WHERE column_id = ${columnId} AND workspace_id = ${input.workspaceId} AND deleted_at IS NULL),0) + ${POSITION_GAP}`,
		plan_position: position,
		updated_at: sql`now()`,
	};
	if ("startDate" in input.body && !("error" in input.dates)) {
		values.start_date = parsedDateValue(input.dates, "startDate");
	}
	if ("endDate" in input.body && !("error" in input.dates)) {
		values.due_date = parsedDateValue(input.dates, "endDate");
	}

	if (sprint) await setSprintLogActor(trx, input.actor);
	const inserted = await trx
		.insertInto("cards")
		.values(values as never)
		.returning("id")
		.executeTakeFirstOrThrow();
	return { id: inserted.id, keyNumber };
}

async function hydrateCreatedItem(
	trx: DBTransaction,
	input: CreateInput,
	metadata: NormalizedTaskCreateMetadata,
	created: { id: number; keyNumber: number },
	columnId: number,
	sprint: CreateSprint | null,
): Promise<Record<string, unknown>> {
	if ((metadata.assigneeIds ?? []).length > 0) {
		await syncTrackerItemAssignees(trx, created.id, metadata.assigneeIds!);
	}
	if ((metadata.labelIds ?? []).length > 0) {
		await syncLabels(trx, created.id, metadata.labelIds!);
	}
	await recordActivity(trx, input.actor, input.workspaceId, "create", {
		cardId: created.id,
		toColumnId: columnId,
		payload: {
			cardTitle: input.title,
			key: formatKey(input.prefix, created.keyNumber),
			...(sprint && { sprintId: sprint.id, sprintName: sprint.name }),
		},
	});
	const item = await resolveWorkItemByKey(
		trx,
		input.workspaceId,
		created.keyNumber,
		input.prefix,
	);
	if (!item) throw new Error("create failed");
	if ("startDate" in input.body) {
		item.startDate = parsedDateValue(input.dates, "startDate");
	}
	if ("endDate" in input.body) {
		item.dueDate = parsedDateValue(input.dates, "endDate");
	}
	return item as Record<string, unknown>;
}

/** Creates one Task inside the caller's transaction. */
export async function createTrackerItem(
	trx: DBTransaction,
	input: CreateInput,
): Promise<CreateTrackerItemResult> {
	const metadata = await validateCreate(trx, input);
	if ("kind" in metadata) return metadata;
	const sprint = await resolveCreateSprint(
		trx,
		input.body.sprintId,
		metadata.projectId ?? null,
	);
	if (sprint && "kind" in sprint) return sprint;
	const destination = await lockTaskBacklog(trx, input.workspaceId, {
		projectId: metadata.projectId,
	});
	if (destination.kind !== "ready")
		return {
			kind: "conflict",
			error: backlogConflictMessage(destination.kind),
		};
	const { column } = destination;
	const fieldErrors: Record<string, string> = {};
	await validateSignableAssignee(trx, input.workspaceId, column, fieldErrors);
	if (fieldErrors.columnId) return { kind: "invalid", fieldErrors };
	if (column.is_signable && column.signable_assignee_id !== null)
		metadata.assigneeIds = [
			...new Set([
				...(metadata.assigneeIds ?? []),
				column.signable_assignee_id,
			]),
		];
	const created = await insertTrackerItem(
		trx,
		input,
		metadata,
		column.id,
		sprint,
	);
	const item = await hydrateCreatedItem(
		trx,
		input,
		metadata,
		created,
		column.id,
		sprint,
	);
	return { kind: "created", id: created.id, item };
}
