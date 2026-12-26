import type { Request, Response } from "express";
import {
	type AncestorOutcome,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { getAttachmentStorage } from "../../lib/attachment-storage.js";
import { logger } from "../../lib/logger.js";
import { backlogConflictMessage } from "../../lib/task-create-backlog.js";
import { requestedEpicId } from "../../lib/work-item-epic.js";
import { workItemRefusal } from "../../lib/work-item-refusal.js";
import { sendValidationError } from "../../validators/http.js";
import {
	persistCreatedCard,
	removeWrittenAttachments,
	writeUploadedAttachments,
} from "./card-create-persistence.js";
import { publishCreatedResult } from "./card-create-publish.js";
import type { CreateResult, WrittenAttachment } from "./card-create-types.js";
import {
	prepareCreate,
	prepareCreateRequest,
} from "./card-create-validation.js";

function respondToCreateFailure(
	res: Response,
	result: Exclude<CreateResult, { kind: "ok" }>,
): Response {
	if (result.kind === "missing_backlog") {
		return res.status(409).json({ error: backlogConflictMessage("missing") });
	}
	if (result.kind === "backlog_changed") {
		return res.status(409).json({ error: backlogConflictMessage("changed") });
	}
	if (result.kind === "wip") {
		return res.status(409).json({ error: backlogConflictMessage("full") });
	}
	return sendValidationError(res, {
		error: "Some card fields are invalid",
		fieldErrors: result.fieldErrors,
	});
}

export async function createCard(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const preparedRequest = await prepareCreateRequest(req, workspaceId);
	if (preparedRequest.kind === "bad_request") {
		return sendValidationError(res, {
			error: preparedRequest.error,
			...(preparedRequest.fieldErrors
				? { fieldErrors: preparedRequest.fieldErrors }
				: {}),
		});
	}

	const { input, attachments } = preparedRequest;
	const attachmentStorage = getAttachmentStorage();
	let writtenAttachments: WrittenAttachment[];
	try {
		writtenAttachments = await writeUploadedAttachments(
			attachmentStorage,
			attachments,
		);
	} catch (error) {
		logger.error({ err: error }, "Failed to write card attachments");
		return res.status(500).json({ error: "Unable to store card attachments" });
	}

	let outcome: AncestorOutcome<CreateResult>;
	try {
		outcome = await runWithAncestors<CreateResult>({
			workspaceId,
			actor: input.actor,
			subject: { epicId: requestedEpicId(input.body.epicId) },
			confirmed: input.reopenAncestors,
			workspaceLock: "exclusive",
			work: async (trx) => {
				const prepared = await prepareCreate(trx, input);
				if (prepared.kind !== "ready") return prepared;
				return persistCreatedCard(trx, input, prepared, writtenAttachments);
			},
			succeeded: (created) => created.kind === "ok",
		});
	} catch (error) {
		await removeWrittenAttachments(attachmentStorage, writtenAttachments);
		// The error handler says why the database refused it.
		if (workItemRefusal(error)) throw error;
		logger.error({ err: error }, "Failed to create card with attachments");
		return res.status(500).json({ error: "Unable to create card" });
	}
	if (!outcome.ok) {
		await removeWrittenAttachments(attachmentStorage, writtenAttachments);
		return res.status(409).json(outcome.body);
	}
	const { result, reopened } = outcome;
	if (result.kind !== "ok") {
		await removeWrittenAttachments(attachmentStorage, writtenAttachments);
		return respondToCreateFailure(res, result);
	}

	await publishReopenedAncestors(workspaceId, input.actor, reopened);
	await publishCreatedResult(workspaceId, input.actor, result);
	return res.status(201).json(result.card);
}
