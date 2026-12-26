import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { POSITION_GAP } from "../../core/position.js";
import { db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { type BoardEvent, publishEvent } from "../../realtime.js";
import {
	COLUMN_STATUS_ROLE_MESSAGE,
	type ColumnStatusRoleInput,
	columnStatusRoleSchema,
} from "../../validators/column.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { validateColumnName } from "../../validators/input-length.js";
import { columnIdParam } from "./board-schemas.js";
import { refuseNewProjectColumn } from "./column-create-project.js";
import { columnDeletionRouter } from "./column-deletion-routes.js";
import { updateColumnWithStatusRemap } from "./column-is-done-remap.js";
import { parseColumnPatch } from "./column-patch-parse.js";
import { RETURNING_COLUMNS } from "./column-returning.js";
import { columnRefusal } from "./column-rights.js";
import { columnsBatchRouter } from "./columns-batch.js";

const newColumnProject = z.int().positive().max(2_147_483_647).optional();

export const columnsRouter = Router({ mergeParams: true });
columnsRouter.use(columnsBatchRouter);
columnsRouter.use(columnDeletionRouter);

columnsRouter.post("/columns", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;

	const { title } = req.body ?? {};
	const titleValidation = validateColumnName(title ?? "");
	if (!titleValidation.valid) {
		return sendValidationError(res, { error: titleValidation.error as string });
	}
	// Omitted roles fall back to the insert trigger's default (#284).
	let statusRole: ColumnStatusRoleInput | undefined;
	if (req.body?.statusRole !== undefined) {
		const parsedRole = parseWith(columnStatusRoleSchema, req.body.statusRole, {
			message: COLUMN_STATUS_ROLE_MESSAGE,
		});
		if (!parsedRole.ok) return sendValidationError(res, parsedRole.body);
		statusRole = parsedRole.data;
	}
	const parsedProject = parseWith(newColumnProject, req.body?.projectId, {
		message: "invalid project id",
	});
	if (!parsedProject.ok) return sendValidationError(res, parsedProject.body);
	const projectId = parsedProject.data ?? null;

	const created = await db.transaction().execute(async (trx) => {
		if (projectId !== null) {
			const refusal = await refuseNewProjectColumn(trx, req, projectId);
			if (refusal) return { refusal };
		}
		const column = await trx
			.insertInto("columns")
			.values({
				title: titleValidation.trimmed as string,
				workspace_id: workspaceId,
				project_id: projectId,
				position: sql<number>`COALESCE((SELECT MAX(position) FROM columns WHERE workspace_id = ${workspaceId} AND project_id IS NOT DISTINCT FROM ${projectId}::int AND retired_at IS NULL), 0) + ${POSITION_GAP}`,
				status_role: statusRole,
			})
			.returning(RETURNING_COLUMNS)
			.executeTakeFirstOrThrow();
		await recordActivity(trx, req.user!, workspaceId, "create", {
			payload: {
				columnTitle: column.title,
				statusRole: column.status_role,
				...(projectId !== null && { projectId }),
			},
		});
		return { column };
	});
	if (created.refusal) {
		return res.status(created.refusal.status).json(created.refusal.body);
	}
	await publishEvent(workspaceId, {
		type: "column.created",
		actor: req.user!,
	});
	res.status(201).json(created.column);
});

columnsRouter.patch(
	"/columns/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const parsedId = parseWith(columnIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const id = parsedId.data;

		const parsedPatch = await parseColumnPatch(req.body, workspaceId);
		if ("error" in parsedPatch) {
			return sendValidationError(res, { error: parsedPatch.error });
		}
		const { patchFields, isDone, statusRole } = parsedPatch;

		// isDone and statusRole changes must serialize on the workspace row and
		// update the normalized card status in the same transaction (#284).
		if (isDone !== undefined || statusRole !== undefined) {
			const result = await updateColumnWithStatusRemap({
				workspaceId,
				columnId: id,
				isDone,
				patchFields,
				actor: req.user!,
				role: req.workspace!.role,
			});

			if (result.kind === "not_found") {
				return res.status(404).json({ error: result.error });
			}
			if (result.kind === "forbidden") {
				return res.status(403).json({ error: result.error });
			}
			if (result.kind === "required_column") {
				return res.status(409).json({ error: result.error, code: result.kind });
			}

			for (const event of result.cardEvents) {
				await publishEvent(workspaceId, { ...event, actor: req.user! });
			}
			await publishEvent(workspaceId, {
				type: "column.updated",
				actor: req.user!,
				payload: {
					columnTitle: result.updated.title,
					isDone: result.updated.is_done,
					isSignable: result.updated.is_signable,
					signableAssigneeId: result.updated.signable_assignee_id,
					color: result.updated.color,
					statusRole: result.updated.status_role,
				},
			} as BoardEvent);
			res.json(result.updated);
			return;
		}

		const result = await db.transaction().execute(async (trx) => {
			await shareWorkspaceLock(trx, workspaceId);
			// Also matches agent board columns, which have no project.
			const target = await trx
				.selectFrom("columns")
				.select("project_id")
				.where("id", "=", id)
				.where("workspace_id", "=", workspaceId)
				.where("retired_at", "is", null)
				.executeTakeFirst();
			if (!target) return undefined;
			const actor = { id: req.user!.id, role: req.workspace!.role };
			const denied = await columnRefusal(
				trx,
				workspaceId,
				actor,
				target.project_id,
			);
			if (denied) return { denied };
			const column = await trx
				.updateTable("columns")
				.set(patchFields)
				.where("id", "=", id)
				.where("workspace_id", "=", workspaceId)
				.where("retired_at", "is", null)
				.returning(RETURNING_COLUMNS)
				.executeTakeFirst();
			if (!column) return undefined;
			await recordActivity(trx, req.user!, workspaceId, "update", {
				payload: {
					columnId: id,
					columnTitle: column.title,
					...(isDone !== undefined && { isDone }),
					isSignable: column.is_signable,
					signableAssigneeId: column.signable_assignee_id,
					color: column.color,
				},
			});
			return { column };
		});
		if (!result) return res.status(404).json({ error: "column not found" });
		if (result.denied) {
			const status = result.denied.kind === "forbidden" ? 403 : 404;
			return res.status(status).json({ error: result.denied.error });
		}
		const updated = result.column;
		await publishEvent(workspaceId, {
			type: "column.updated",
			actor: req.user!,
			payload: {
				columnTitle: updated.title,
				...(isDone !== undefined && { isDone }),
				isSignable: updated.is_signable,
				signableAssigneeId: updated.signable_assignee_id,
				color: updated.color,
			},
		} as BoardEvent);
		res.json(updated);
	},
);
