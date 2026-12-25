import { Router } from "express";
import { sql } from "kysely";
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
import {
	deleteColumnWithStatusRemap,
	updateColumnWithStatusRemap,
} from "./column-is-done-remap.js";
import { parseColumnPatch } from "./column-patch-parse.js";
import { RETURNING_COLUMNS } from "./column-returning.js";
import { columnsBatchRouter } from "./columns-batch.js";

export const columnsRouter = Router({ mergeParams: true });
columnsRouter.use(columnsBatchRouter);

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
	const created = await db.transaction().execute(async (trx) => {
		const column = await trx
			.insertInto("columns")
			.values({
				title: titleValidation.trimmed as string,
				workspace_id: workspaceId,
				position: sql<number>`COALESCE((SELECT MAX(position) FROM columns WHERE workspace_id = ${workspaceId} AND retired_at IS NULL), 0) + ${POSITION_GAP}`,
				status_role: statusRole,
			})
			.returning(RETURNING_COLUMNS)
			.executeTakeFirstOrThrow();
		await recordActivity(trx, req.user!, workspaceId, "create", {
			payload: { columnTitle: column.title, statusRole: column.status_role },
		});
		return column;
	});
	await publishEvent(workspaceId, {
		type: "column.created",
		actor: req.user!,
	});
	res.status(201).json(created);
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
			});

			if (result.kind === "not_found") {
				return res.status(404).json({ error: "column not found" });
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

		const updated = await db.transaction().execute(async (trx) => {
			await shareWorkspaceLock(trx, workspaceId);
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
			return column;
		});
		if (!updated) return res.status(404).json({ error: "column not found" });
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

columnsRouter.delete(
	"/columns/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const parsedId = parseWith(columnIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const id = parsedId.data;
		const result = await deleteColumnWithStatusRemap({
			workspaceId,
			columnId: id,
			actor: req.user!,
		});
		if (result.kind === "not_found") {
			return res.status(404).json({ error: "column not found" });
		}
		if (result.kind === "required_column") {
			return res.status(409).json({ error: result.error, code: result.kind });
		}
		if (result.kind === "has_parent_tasks") {
			return res.status(409).json({
				error:
					"This column has tasks with Subtasks. Move those tasks to another column first.",
				code: "column_has_parent_tasks",
			});
		}
		for (const event of result.cardEvents) {
			await publishEvent(workspaceId, { ...event, actor: req.user! });
		}
		await publishEvent(workspaceId, {
			type: "column.deleted",
			actor: req.user!,
			payload: { columnTitle: result.deletedTitle },
		} as BoardEvent);
		res.status(204).end();
	},
);
