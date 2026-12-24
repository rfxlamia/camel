// #408: convert a project's milestones into phases, on request.
import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { positionBetween } from "../../core/position.js";
import { db } from "../../db/kysely.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { recordPhaseActivity } from "./tracker-phase-queries.js";
import { PHASE_COLUMNS, serializePhase } from "./tracker-phase-serialize.js";
import {
	checkProjectManager,
	manageRefusal,
} from "./tracker-project-managers.js";
import { nameField, projectIdParam } from "./tracker-schemas.js";

export const trackerMilestoneConvertRouter = Router({ mergeParams: true });

const CONVERT_REFUSAL = manageRefusal("convert this project's milestones");

/** Every unconverted milestone by default; `name` renames one on the way. */
const convertBody = z.object({
	milestones: z
		.array(
			z.object({ id: z.number().int().positive(), name: nameField.optional() }),
		)
		.max(500)
		.optional(),
});

const NAME_CONFLICT = {
	error: "A phase already uses this name. Rename the milestone to continue.",
	code: "name_conflict",
};

function isNameIndexConflict(err: unknown): boolean {
	return (
		typeof err === "object" &&
		err !== null &&
		"code" in err &&
		err.code === "23505" &&
		"constraint" in err &&
		err.constraint === "idx_tracker_phases_project_name"
	);
}

trackerMilestoneConvertRouter.post(
	"/tracker/projects/:projectId/milestones/convert",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;
		const parsedProjectId = parseWith(projectIdParam, req.params.projectId);
		if (!parsedProjectId.ok) {
			return sendValidationError(res, parsedProjectId.body);
		}
		const projectId = parsedProjectId.data;
		const parsedBody = parseWith(convertBody, req.body ?? {}, {
			fieldErrors: true,
		});
		if (!parsedBody.ok) return sendValidationError(res, parsedBody.body);
		const picks = parsedBody.data.milestones;

		let result;
		try {
			result = await db.transaction().execute(async (trx) => {
				await shareWorkspaceLock(trx, workspaceId);
				const access = await checkProjectManager(
					trx,
					workspaceId,
					actor.id,
					role,
					projectId,
				);
				if (access !== "ok") return access;

				// Serialize conversions of one project: wait here, then read fresh.
				const all = await trx
					.selectFrom("tracker_milestones")
					.select("id")
					.where("project_id", "=", projectId)
					.where("workspace_id", "=", workspaceId)
					.forUpdate()
					.execute();
				const known = new Set(all.map((m) => m.id));
				if (picks?.some((p) => !known.has(p.id))) return "unknown" as const;

				const pending = await trx
					.selectFrom("tracker_milestones as m")
					.select([
						"m.id",
						"m.name",
						sql<string>`to_char(m.start_date, 'YYYY-MM-DD')`.as("start_date"),
						sql<string>`to_char(m.end_date, 'YYYY-MM-DD')`.as("end_date"),
					])
					.where("m.project_id", "=", projectId)
					.where("m.workspace_id", "=", workspaceId)
					.where(
						sql<boolean>`NOT EXISTS (
							SELECT 1 FROM tracker_phases tp WHERE tp.source_milestone_id = m.id
						)`,
					)
					.$if(picks !== undefined, (qb) =>
						qb.where(
							"m.id",
							"in",
							(picks ?? []).length > 0 ? picks!.map((p) => p.id) : [0],
						),
					)
					.orderBy("m.start_date")
					.orderBy("m.end_date")
					.orderBy("m.id")
					.execute();
				if (pending.length === 0) return { created: [] };

				const items = pending.map((m) => ({
					...m,
					finalName: picks?.find((p) => p.id === m.id)?.name ?? m.name,
				}));

				// Compare in SQL so the check matches the unique index on lower(name).
				const keyed = await sql<{ t: string; k: string }>`
					SELECT t, lower(t) AS k FROM unnest(${items.map((i) => i.finalName)}::text[]) AS t
				`.execute(trx);
				const keyOf = new Map(keyed.rows.map((r) => [r.t, r.k]));
				const taken = await trx
					.selectFrom("tracker_phases")
					.select(sql<string>`lower(name)`.as("k"))
					.where("project_id", "=", projectId)
					.where("deleted_at", "is", null)
					.execute();
				const takenKeys = new Set(taken.map((t) => t.k));
				const counts = new Map<string, number>();
				for (const i of items) {
					const k = keyOf.get(i.finalName) ?? i.finalName;
					counts.set(k, (counts.get(k) ?? 0) + 1);
				}
				const conflicts = items
					.filter((i) => {
						const k = keyOf.get(i.finalName) ?? i.finalName;
						return takenKeys.has(k) || (counts.get(k) ?? 0) > 1;
					})
					.map((i) => ({ milestoneId: i.id, name: i.finalName }));
				if (conflicts.length > 0) return { conflicts };

				const positionRow = await trx
					.selectFrom("tracker_phases")
					.select(sql<number | null>`max(position)`.as("max_position"))
					.where("project_id", "=", projectId)
					.where("deleted_at", "is", null)
					.executeTakeFirst();
				let previous = positionRow?.max_position ?? null;

				const created = [];
				for (const item of items) {
					const position = positionBetween(previous, null);
					const row = await trx
						.insertInto("tracker_phases")
						.values({
							project_id: projectId,
							name: item.finalName,
							start_date: item.start_date,
							end_date: item.end_date,
							position,
							source_milestone_id: item.id,
						})
						.onConflict((oc) => oc.column("source_milestone_id").doNothing())
						.returning(PHASE_COLUMNS)
						.executeTakeFirst();
					if (!row) continue;
					previous = position;
					await recordPhaseActivity(
						trx,
						actor,
						workspaceId,
						"tracker_phase_created",
						{
							payload: {
								phaseId: row.id,
								projectId,
								name: item.finalName,
								milestoneId: item.id,
							},
						},
					);
					created.push(row);
				}
				return { created };
			});
		} catch (err) {
			if (isNameIndexConflict(err)) {
				return res.status(409).json({ ...NAME_CONFLICT, conflicts: [] });
			}
			throw err;
		}

		if (result === "not_found") {
			return res.status(404).json({ error: "project not found" });
		}
		if (result === "forbidden") return res.status(403).json(CONVERT_REFUSAL);
		if (result === "unknown") {
			return res.status(404).json({ error: "milestone not found" });
		}
		if ("conflicts" in result) {
			return res
				.status(409)
				.json({ ...NAME_CONFLICT, conflicts: result.conflicts });
		}
		if (result.created.length > 0) {
			await publishEvent(workspaceId, {
				type: "tracker.phase.created",
				actor,
			});
		}
		res.status(201).json({ phases: result.created.map(serializePhase) });
	},
);
