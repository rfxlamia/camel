// #408: complete a phase explicitly, and reopen it.
import { type Request, type Response, Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { type DBTransaction, db } from "../../db/kysely.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { calendarDate } from "./tracker-milestone-schemas.js";
import { recordPhaseActivity } from "./tracker-phase-queries.js";
import {
	formatDate,
	PHASE_COLUMNS,
	serializePhase,
} from "./tracker-phase-serialize.js";
import {
	checkProjectManager,
	manageRefusal,
} from "./tracker-project-managers.js";
import { phaseIdParam, requiredVersion } from "./tracker-schemas.js";

export const trackerPhaseCompletionRouter = Router({ mergeParams: true });

const REFUSAL = manageRefusal("complete or reopen this project's phases");
const REASON_MAX = 500;

const completeBody = z.object({
	version: requiredVersion,
	completedOn: calendarDate("completedOn").optional(),
	reason: z
		.string({ error: "reason must be text" })
		.trim()
		.max(REASON_MAX, {
			error: `reason must be at most ${REASON_MAX} characters`,
		})
		.optional(),
});
const reopenBody = z.object({ version: requiredVersion });

const STALE = {
	error: "Someone else updated this phase first.",
	code: "version_conflict",
};

/**
 * Open Tasks of a phase: none done or canceled, none deleted. Subtasks and
 * Epics carry no phase, so only Tasks are counted.
 */
async function openTaskCount(
	trx: DBTransaction,
	phaseId: number,
): Promise<number> {
	const { open } = await trx
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select(
			sql<number>`(count(*) FILTER (
				WHERE COALESCE(st.category, '') NOT IN ('completed', 'canceled')
			))::int`.as("open"),
		)
		.where("c.phase_id", "=", phaseId)
		.where("c.item_type", "=", "task")
		.where("c.deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	return open;
}

type Outcome =
	| "not_found"
	| "forbidden"
	| "stale"
	| "completed"
	| "not_completed"
	| "future"
	| { reasonRequired: number }
	| { phase: ReturnType<typeof serializePhase> };

/**
 * Locks the phase after the manager check; the caller decides what follows.
 * The lock select checks `deleted_at` again: a delete may commit while it waits.
 */
async function lockPhase(trx: DBTransaction, req: Request, phaseId: number) {
	const { workspaceId, role } = req.workspace!;
	await shareWorkspaceLock(trx, workspaceId);
	const found = await trx
		.selectFrom("tracker_phases as tp")
		.innerJoin("tracker_projects as tpr", "tpr.id", "tp.project_id")
		.select(["tp.project_id"])
		.where("tp.id", "=", phaseId)
		.where("tp.deleted_at", "is", null)
		.where("tpr.workspace_id", "=", workspaceId)
		.where("tpr.deleted_at", "is", null)
		.executeTakeFirst();
	if (!found) return "not_found" as const;
	const access = await checkProjectManager(
		trx,
		workspaceId,
		req.user!.id,
		role,
		found.project_id,
	);
	if (access !== "ok") return access;
	const locked = await trx
		.selectFrom("tracker_phases")
		.select([
			"id",
			"project_id",
			"name",
			"version",
			"completed_on",
			"completion_reason",
		])
		.where("id", "=", phaseId)
		.where("deleted_at", "is", null)
		.forUpdate()
		.executeTakeFirst();
	return locked ?? ("not_found" as const);
}

function reply(res: Response, outcome: Outcome) {
	if (outcome === "not_found") {
		return res.status(404).json({ error: "Not found" });
	}
	if (outcome === "forbidden") return res.status(403).json(REFUSAL);
	if (outcome === "stale") return res.status(409).json(STALE);
	if (outcome === "completed") {
		return res.status(409).json({
			error: "This phase is already completed.",
			code: "phase_completed",
		});
	}
	if (outcome === "not_completed") {
		return res.status(409).json({
			error: "This phase is not completed.",
			code: "phase_not_completed",
		});
	}
	if (outcome === "future") {
		return sendValidationError(res, {
			error: "completedOn cannot be in the future",
			fieldErrors: { completedOn: "completedOn cannot be in the future" },
		});
	}
	if ("reasonRequired" in outcome) {
		const tasks =
			outcome.reasonRequired === 1
				? "1 open task"
				: `${outcome.reasonRequired} open tasks`;
		const error = `This phase has ${tasks}. Give a reason to complete it.`;
		return sendValidationError(res, { error, fieldErrors: { reason: error } });
	}
	return null;
}

trackerPhaseCompletionRouter.post(
	"/tracker/phases/:id/complete",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const actor = req.user!;
		const parsedId = parseWith(phaseIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const phaseId = parsedId.data;
		const parsed = parseWith(completeBody, req.body ?? {}, {
			fieldErrors: true,
		});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const { version, completedOn, reason } = parsed.data;

		const outcome: Outcome = await db.transaction().execute(async (trx) => {
			const phase = await lockPhase(trx, req, phaseId);
			if (typeof phase === "string") return phase;
			if (phase.version !== version) return "stale";
			if (phase.completed_on !== null) return "completed";
			if (completedOn !== undefined) {
				const { future } = await sql<{ future: boolean }>`
					SELECT ${completedOn}::date > current_date + 1 AS future
				`
					.execute(trx)
					.then((r) => r.rows[0]!);
				if (future) return "future";
			}
			const open = await openTaskCount(trx, phaseId);
			if (open > 0 && !reason) return { reasonRequired: open };

			const row = await trx
				.updateTable("tracker_phases")
				.set({
					completed_on: completedOn ?? sql<string>`current_date`,
					completion_reason: open > 0 ? (reason ?? null) : null,
					version: sql`version + 1`,
					updated_at: sql`now()`,
				})
				.where("id", "=", phaseId)
				.returning(PHASE_COLUMNS)
				.executeTakeFirstOrThrow();
			await recordPhaseActivity(
				trx,
				actor,
				workspaceId,
				"tracker_phase_completed",
				{
					payload: {
						phaseId,
						projectId: phase.project_id,
						name: phase.name,
						completedOn: formatDate(row.completed_on ?? null),
						openTasks: open,
						reason: open > 0 ? (reason ?? null) : null,
					},
				},
			);
			return { phase: serializePhase(row) };
		});

		const refused = reply(res, outcome);
		if (refused) return refused;
		await publishEvent(workspaceId, { type: "tracker.phase.updated", actor });
		res.json((outcome as { phase: unknown }).phase);
	},
);

trackerPhaseCompletionRouter.post(
	"/tracker/phases/:id/reopen",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const actor = req.user!;
		const parsedId = parseWith(phaseIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const phaseId = parsedId.data;
		const parsed = parseWith(reopenBody, req.body ?? {}, {
			fieldErrors: true,
		});
		if (!parsed.ok) return sendValidationError(res, parsed.body);

		const outcome: Outcome = await db.transaction().execute(async (trx) => {
			const phase = await lockPhase(trx, req, phaseId);
			if (typeof phase === "string") return phase;
			if (phase.version !== parsed.data.version) return "stale";
			if (phase.completed_on === null) return "not_completed";
			const row = await trx
				.updateTable("tracker_phases")
				.set({
					completed_on: null,
					completion_reason: null,
					version: sql`version + 1`,
					updated_at: sql`now()`,
				})
				.where("id", "=", phaseId)
				.returning(PHASE_COLUMNS)
				.executeTakeFirstOrThrow();
			await recordPhaseActivity(
				trx,
				actor,
				workspaceId,
				"tracker_phase_reopened",
				{
					payload: {
						phaseId,
						projectId: phase.project_id,
						name: phase.name,
						completedOn: formatDate(phase.completed_on),
						reason: phase.completion_reason,
					},
				},
			);
			return { phase: serializePhase(row) };
		});

		const refused = reply(res, outcome);
		if (refused) return refused;
		await publishEvent(workspaceId, { type: "tracker.phase.updated", actor });
		res.json((outcome as { phase: unknown }).phase);
	},
);
