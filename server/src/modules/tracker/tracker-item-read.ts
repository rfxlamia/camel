import type { Request, Response } from "express";
import { formatKey } from "../../core/tracker-key.js";
import {
	recordListDuration,
	WORK_ITEMS_LIST_THRESHOLD_MS,
} from "../../core/work-item-latency.js";
import { db } from "../../db/kysely.js";
import { logger } from "../../lib/logger.js";
import { getWorkItemEvents } from "../../lib/work-item-events.js";
import {
	legacyTrackerItemResponse,
	listMergedWorkItems,
} from "../../lib/work-item-response.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import {
	resolveWorkItemByKey,
	workspacePrefix,
} from "./tracker-item-route-helpers.js";
import { listProjectQuery, parseTrackerKey } from "./tracker-schemas.js";

export async function listTrackerItemsHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const prefix = await workspacePrefix(db, workspaceId);
	if (!prefix) return res.status(404).json({ error: "Not found" });

	const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
	const project = parseWith(listProjectQuery, req.query);
	if (!project.ok) return sendValidationError(res, project.body);
	const start = performance.now();
	const items = await listMergedWorkItems(
		db,
		workspaceId,
		prefix,
		q,
		project.data.projectId,
	);
	const ms = performance.now() - start;
	recordListDuration(ms);
	if (ms > WORK_ITEMS_LIST_THRESHOLD_MS) {
		logger.warn({ ms, workspaceId }, "work_items_list_slow");
	}
	res.json(
		!req.legacyTrackerPath
			? items
			: items.map((item) =>
					item.source === "board"
						? legacyTrackerItemResponse(item, false)
						: item,
				),
	);
}

export async function getTrackerItemHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const key = parseTrackerKey(req.params.key);
	if (!key.ok) return sendValidationError(res, key.body);
	const parsed = key.data;

	const prefix = await workspacePrefix(db, workspaceId);
	if (!prefix) return res.status(404).json({ error: "Not found" });

	const redirectFrom =
		parsed.prefix !== prefix
			? formatKey(parsed.prefix, parsed.keyNumber)
			: undefined;

	const item = await resolveWorkItemByKey(
		db,
		workspaceId,
		parsed.keyNumber,
		prefix,
		redirectFrom,
	);
	if (!item) return res.status(404).json({ error: "Not found" });
	res.json(
		item.source === "board"
			? legacyTrackerItemResponse(item, !req.legacyTrackerPath)
			: item,
	);
}

export async function getTrackerItemEventsHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const key = parseTrackerKey(req.params.key);
	if (!key.ok) return sendValidationError(res, key.body);
	const parsed = key.data;

	const events = await getWorkItemEvents(db, workspaceId, parsed.keyNumber);
	if (!events) {
		return res.status(404).json({ error: "Not found" });
	}

	return res.json({ events });
}
