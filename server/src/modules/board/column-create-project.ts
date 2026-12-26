// #472 (R3): the checks before a column is added to a project's workflow.
import type { Request } from "express";
import type { DBTransaction } from "../../db/kysely.js";
import { ownColumnIds } from "../../lib/effective-workflow.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { columnRefusal } from "./column-rights.js";

export async function refuseNewProjectColumn(
	trx: DBTransaction,
	req: Request,
	projectId: number,
) {
	const { workspaceId, role } = req.workspace!;
	// Holds the project and its managers until the column is in.
	await shareWorkspaceLock(trx, workspaceId);
	const actor = { id: req.user!.id, role };
	const denied = await columnRefusal(trx, workspaceId, actor, projectId);
	if (denied) {
		return denied.kind === "forbidden"
			? { status: 403, body: { error: denied.error } }
			: { status: 404, body: { error: "project not found" } };
	}
	const own = await ownColumnIds(trx, workspaceId, projectId);
	if (own.length > 0) return null;
	return {
		status: 409,
		body: {
			error: "This project uses the workspace's columns.",
			code: "workflow_inherited",
		},
	};
}
