import type { Request, Response } from "express";
import { sql } from "kysely";
import { formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { findBoardCardByKeyNumber } from "../../lib/work-item-response.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { optionalVersion } from "../../validators/schemas.js";
import {
	classifyWriteFailure,
	findColumnlessItem,
} from "./tracker-item-merged-queries.js";
import { workspacePrefix } from "./tracker-item-route-helpers.js";
import { parseTrackerKey } from "./tracker-schemas.js";

export async function deleteTrackerItemHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	const key = parseTrackerKey(req.params.key);
	if (!key.ok) return sendValidationError(res, key.body);
	const parsed = key.data;

	const parsedVersion = parseWith(optionalVersion, req.body?.version);
	if (!parsedVersion.ok) return sendValidationError(res, parsedVersion.body);
	const version = parsedVersion.data;

	const existing = await findColumnlessItem(db, workspaceId, parsed.keyNumber);
	if (!existing) {
		const boardCard = await findBoardCardByKeyNumber(
			db,
			workspaceId,
			parsed.keyNumber,
		);
		if (boardCard) {
			return res.status(409).json({
				error: "Board items must be deleted from the board.",
				code: "board_item_use_card_api",
			});
		}
		return res.status(404).json({ error: "Not found" });
	}

	type DeleteResult =
		| { kind: "not_found" }
		| { kind: "conflict" }
		| { kind: "ok"; parentId: number | null };

	const result: DeleteResult = await db.transaction().execute(async (trx) => {
		await setSprintLogActor(trx, actor);
		// Project deletion locks the workspace before its cards.
		await shareWorkspaceLock(trx, workspaceId);
		const row = await trx
			.updateTable("cards")
			.set({ deleted_at: sql`now()`, updated_at: sql`now()` })
			.where("id", "=", existing.id)
			.where("workspace_id", "=", workspaceId)
			.where("column_id", "is", null)
			.where("deleted_at", "is", null)
			.where("item_type", "<>", "epic")
			.$if(version !== undefined, (qb) =>
				qb.where("version", "=", version as number),
			)
			.returning(["id", "title", "parent_id"])
			.executeTakeFirst();

		if (!row) {
			return {
				kind: await classifyWriteFailure(trx, workspaceId, existing.id),
			};
		}

		await recordTrackerItemActivity(
			trx,
			actor,
			workspaceId,
			"tracker_item_deleted",
			{
				cardId: row.id,
				payload: { title: row.title },
			},
		);

		return { kind: "ok", parentId: row.parent_id };
	});

	if (result.kind === "not_found") {
		return res.status(404).json({ error: "Not found" });
	}
	if (result.kind === "conflict") {
		return res.status(409).json({
			error: "Someone else updated this item first.",
			code: "version_conflict",
		});
	}

	const prefix = (await workspacePrefix(db, workspaceId))!;
	await publishEvent(workspaceId, {
		type: "tracker.deleted",
		actor,
		trackerItemId: existing.id,
		// Lists do not hold a Subtask, but its Task's row counts it.
		payload: {
			key: formatKey(prefix, parsed.keyNumber),
			parentId: result.parentId,
		},
	});
	res.status(204).send();
}
