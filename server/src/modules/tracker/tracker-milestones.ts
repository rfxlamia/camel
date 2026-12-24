// #237: project milestones (named dates shown on the tracker timeline).
import { Router } from "express";
import { sql } from "kysely";
import { type DBExecutor, db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { trackerMilestoneConvertRouter } from "./tracker-milestone-convert.js";
import {
	milestoneBody,
	milestoneIdParam,
} from "./tracker-milestone-schemas.js";
import { formatTimestamp } from "./tracker-phase-serialize.js";
import {
	checkProjectManager,
	manageRefusal,
} from "./tracker-project-managers.js";
import { projectIdParam } from "./tracker-schemas.js";

export const trackerMilestonesRouter = Router({ mergeParams: true });
trackerMilestonesRouter.use(trackerMilestoneConvertRouter);

// Read the DATE as text so the API never shifts it with the server's zone.
const MILESTONE_SELECT = [
	"id",
	"project_id",
	"name",
	sql<string>`to_char(start_date, 'YYYY-MM-DD')`.as("start_date"),
	sql<string>`to_char(end_date, 'YYYY-MM-DD')`.as("end_date"),
	"created_at",
] as const;

type MilestoneRow = {
	id: number;
	project_id: number;
	name: string;
	start_date: string;
	end_date: string;
	created_at: Date | string;
};

function serializeMilestone(row: MilestoneRow) {
	return {
		id: row.id,
		projectId: row.project_id,
		name: row.name,
		startDate: row.start_date,
		endDate: row.end_date,
		createdAt: formatTimestamp(row.created_at),
	};
}

/** `lock: true` keeps the row FOR NO KEY UPDATE, which foreign keys allow. */
export async function liveProject(
	dbExec: DBExecutor,
	workspaceId: number,
	id: number,
	opts: { lock?: boolean } = {},
) {
	return dbExec
		.selectFrom("tracker_projects")
		.select("id")
		.where("id", "=", id)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.$if(opts.lock === true, (qb) => qb.forNoKeyUpdate())
		.executeTakeFirst();
}

const MILESTONES_REFUSAL = manageRefusal("change this project's milestones");

const milestonesPath = "/tracker/projects/:projectId/milestones";

trackerMilestonesRouter.get(
	milestonesPath,
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const parsedProjectId = parseWith(projectIdParam, req.params.projectId);
		if (!parsedProjectId.ok) {
			return sendValidationError(res, parsedProjectId.body);
		}
		const projectId = parsedProjectId.data;
		if (!(await liveProject(db, workspaceId, projectId))) {
			return res.status(404).json({ error: "project not found" });
		}
		const rows = await db
			.selectFrom("tracker_milestones")
			.select([
				...MILESTONE_SELECT,
				sql<boolean>`EXISTS (
					SELECT 1 FROM tracker_phases tp
					WHERE tp.source_milestone_id = tracker_milestones.id
				)`.as("converted"),
			])
			.where("project_id", "=", projectId)
			.where("workspace_id", "=", workspaceId)
			.orderBy("tracker_milestones.start_date")
			.orderBy("tracker_milestones.end_date")
			.orderBy("id")
			.execute();
		res.json({
			milestones: rows.map((row) => ({
				...serializeMilestone(row),
				converted: row.converted,
			})),
		});
	},
);

trackerMilestonesRouter.post(
	milestonesPath,
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;
		const parsedProjectId = parseWith(projectIdParam, req.params.projectId);
		if (!parsedProjectId.ok) {
			return sendValidationError(res, parsedProjectId.body);
		}
		const projectId = parsedProjectId.data;
		const parsedBody = parseWith(milestoneBody, req.body, {
			fieldErrors: true,
		});
		if (!parsedBody.ok) return sendValidationError(res, parsedBody.body);
		const { name, startDate, endDate } = parsedBody.data;

		const created = await db.transaction().execute(async (trx) => {
			await shareWorkspaceLock(trx, workspaceId);
			const access = await checkProjectManager(
				trx,
				workspaceId,
				actor.id,
				role,
				projectId,
			);
			if (access !== "ok") return access;
			const row = await trx
				.insertInto("tracker_milestones")
				.values({
					workspace_id: workspaceId,
					project_id: projectId,
					name,
					start_date: startDate,
					end_date: endDate,
					created_by: actor.id,
				})
				.returning(MILESTONE_SELECT)
				.executeTakeFirstOrThrow();
			await recordActivity(
				trx,
				actor,
				workspaceId,
				"tracker_milestone_created",
				{
					payload: {
						milestoneId: row.id,
						projectId,
						name,
						startDate,
						endDate,
					},
				},
			);
			return row;
		});

		if (created === "not_found") {
			return res.status(404).json({ error: "project not found" });
		}
		if (created === "forbidden") {
			return res.status(403).json(MILESTONES_REFUSAL);
		}
		await publishEvent(workspaceId, {
			type: "tracker.project.updated",
			actor,
		});
		res.status(201).json(serializeMilestone(created));
	},
);

trackerMilestonesRouter.delete(
	"/tracker/milestones/:milestoneId",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;
		const parsedId = parseWith(milestoneIdParam, req.params.milestoneId);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const milestoneId = parsedId.data;

		const removed = await db.transaction().execute(async (trx) => {
			await shareWorkspaceLock(trx, workspaceId);
			const row = await trx
				.selectFrom("tracker_milestones as m")
				.innerJoin("tracker_projects as p", "p.id", "m.project_id")
				.select(["m.id", "m.project_id", "m.name"])
				.where("m.id", "=", milestoneId)
				.where("m.workspace_id", "=", workspaceId)
				.where("p.workspace_id", "=", workspaceId)
				.where("p.deleted_at", "is", null)
				.executeTakeFirst();
			if (!row) return "not_found";
			const access = await checkProjectManager(
				trx,
				workspaceId,
				actor.id,
				role,
				row.project_id,
			);
			if (access !== "ok") return access;
			await trx
				.deleteFrom("tracker_milestones")
				.where("id", "=", row.id)
				.execute();
			await recordActivity(
				trx,
				actor,
				workspaceId,
				"tracker_milestone_deleted",
				{
					payload: {
						milestoneId: row.id,
						projectId: row.project_id,
						name: row.name,
					},
				},
			);
			return access;
		});

		if (removed === "not_found") {
			return res.status(404).json({ error: "milestone not found" });
		}
		if (removed === "forbidden") {
			return res.status(403).json(MILESTONES_REFUSAL);
		}
		await publishEvent(workspaceId, {
			type: "tracker.project.updated",
			actor,
		});
		res.status(204).end();
	},
);
