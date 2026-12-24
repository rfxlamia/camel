import type { Request, Response } from "express";
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { allocateCardIdentity } from "../../core/allocate-card-identity.js";
import { POSITION_GAP } from "../../core/position.js";
import { formatKey } from "../../core/tracker-key.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { extractIntegerIds } from "../../lib/integer-ids.js";
import { logger } from "../../lib/logger.js";
import {
	backlogConflictMessage,
	lockTaskBacklog,
	validateSignableAssignee,
} from "../../lib/task-create-backlog.js";
import { syncTrackerItemAssignees } from "../../lib/tracker-assignees.js";
import { parseDateRange } from "../../lib/tracker-item-parsers.js";
import {
	type NormalizedTaskCreateMetadata,
	type TaskCreateFieldErrors,
	validateTaskCreateMetadata,
} from "../../lib/work-item-create-metadata.js";
import { legacyTrackerItemResponse } from "../../lib/work-item-response.js";
import { lockTaskCreateReferences } from "../../lib/workspace-mutation-lock.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import {
	endOfBucketPosition,
	syncLabels,
	workspacePrefix,
} from "./tracker-item-create-queries.js";
import { resolveWorkItemByKey } from "./tracker-item-route-helpers.js";
import { titleField } from "./tracker-schemas.js";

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

type CreateInput = {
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

type InvalidResult = {
	kind: "invalid";
	fieldErrors: TaskCreateFieldErrors & Record<string, string>;
};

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
	trx: DBExecutor,
	input: CreateInput,
	metadata: NormalizedTaskCreateMetadata,
	columnId: number,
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

async function createInTransaction(
	input: CreateInput,
): Promise<
	CreatedResult | InvalidResult | { kind: "conflict"; error: string }
> {
	return db.transaction().execute(async (trx) => {
		const metadata = await validateCreate(trx, input);
		if ("kind" in metadata) return metadata;
		const destination = await lockTaskBacklog(trx, input.workspaceId);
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
		const created = await insertTrackerItem(trx, input, metadata, column.id);
		const item = await hydrateCreatedItem(
			trx,
			input,
			metadata,
			created,
			column.id,
		);
		return { kind: "created", id: created.id, item };
	});
}

export async function createTrackerItemHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	const body = (req.body ?? {}) as Record<string, unknown>;
	const parsedTitle = parseWith(titleField, body.title);
	if (!parsedTitle.ok) return sendValidationError(res, parsedTitle.body);
	const title = parsedTitle.data;
	const prefix = await workspacePrefix(db, workspaceId);
	if (!prefix) return res.status(404).json({ error: "Not found" });
	const dates =
		"startDate" in body || "endDate" in body
			? parseDateRange(body)
			: { startDate: null, endDate: null };
	const input: CreateInput = {
		workspaceId,
		actor,
		body,
		title,
		description: typeof body.description === "string" ? body.description : "",
		prefix,
		dates,
	};
	const result = await createInTransaction(input);
	if (result.kind === "conflict")
		return res.status(409).json({ error: result.error });
	if (result.kind === "invalid") {
		return sendValidationError(res, {
			error: "Some task fields are invalid",
			fieldErrors: result.fieldErrors,
		});
	}
	try {
		await publishEvent(workspaceId, {
			type: "card.created",
			actor,
			cardId: result.id,
			payload: { key: result.item.key },
		});
	} catch (error) {
		logger.error({ err: error }, "Failed to publish card.created event");
	}
	return res
		.status(201)
		.json(
			legacyTrackerItemResponse(
				result.item,
				Boolean(req.canonicalWorkItemsRoute && !req.legacyTrackerPath),
			),
		);
}
