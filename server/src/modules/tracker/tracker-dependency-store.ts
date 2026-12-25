// #406: writes and reads of finish-to-start links between a project's tasks.
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import {
	recordDependencyChange,
	selectLiveLinks,
} from "../../lib/work-item-dependencies.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import {
	type DependencyLink,
	wouldCreateCycle,
} from "./tracker-dependency-graph.js";
import { liveProject } from "./tracker-milestones.js";

export type LinkChange = DependencyLink & {
	actor: AuthUser;
	workspaceId: number;
	projectId: number;
};

export type AddResult =
	| { kind: "added" | "exists" }
	| { kind: "project_not_found" | "outside_project" | "cycle" | "busy" };

export type RemoveResult = {
	kind: "removed" | "project_not_found" | "not_found";
};

/**
 * Takes the workspace lock, then the project row, which serialises link
 * changes in one project. False when the project is not live.
 */
async function lockProject(
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
): Promise<boolean> {
	await shareWorkspaceLock(trx, workspaceId);
	const project = await liveProject(trx, workspaceId, projectId, {
		lock: true,
	});
	return project !== undefined;
}

async function addInTransaction(
	trx: DBTransaction,
	change: LinkChange,
): Promise<AddResult> {
	const { workspaceId, projectId, predecessorId, successorId } = change;
	if (!(await lockProject(trx, workspaceId, projectId))) {
		return { kind: "project_not_found" };
	}
	// The share lock keeps both tasks in this project until commit. NOWAIT:
	// a reorder or card move locks many cards, so waiting for one card while
	// holding the other could deadlock with it.
	const tasks = await trx
		.selectFrom("cards")
		.select(["id", "title"])
		.where("id", "in", [predecessorId, successorId])
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("item_type", "=", "task")
		.where("deleted_at", "is", null)
		.orderBy("id")
		.forShare()
		.noWait()
		.execute();
	const predecessor = tasks.find((task) => task.id === predecessorId);
	const successor = tasks.find((task) => task.id === successorId);
	if (!predecessor || !successor) return { kind: "outside_project" };

	const links = await selectLiveLinks(trx, projectId).execute();
	if (
		links.some(
			(link) =>
				link.predecessorId === predecessorId &&
				link.successorId === successorId,
		)
	) {
		return { kind: "exists" };
	}
	if (wouldCreateCycle(links, predecessorId, successorId)) {
		return { kind: "cycle" };
	}
	await trx
		.insertInto("tracker_dependencies")
		.values({
			predecessor_id: predecessorId,
			successor_id: successorId,
			project_id: projectId,
			created_by: change.actor.id,
		})
		.execute();
	await recordDependencyChange(trx, "tracker_dependency_added", change, {
		predecessorId,
		successorId,
		predecessorTitle: predecessor.title,
		successorTitle: successor.title,
	});
	return { kind: "added" };
}

export function addDependency(change: LinkChange): Promise<AddResult> {
	return retryWhileBusy(() =>
		db.transaction().execute((trx) => addInTransaction(trx, change)),
	);
}

export async function removeDependency(
	change: LinkChange,
): Promise<RemoveResult> {
	const { workspaceId, projectId, predecessorId, successorId } = change;
	return db.transaction().execute(async (trx) => {
		if (!(await lockProject(trx, workspaceId, projectId))) {
			return { kind: "project_not_found" };
		}
		const link = await selectLiveLinks(trx, projectId)
			.where("d.predecessor_id", "=", predecessorId)
			.where("d.successor_id", "=", successorId)
			.executeTakeFirst();
		if (!link) return { kind: "not_found" };
		const { numDeletedRows } = await trx
			.deleteFrom("tracker_dependencies")
			.where("predecessor_id", "=", predecessorId)
			.where("successor_id", "=", successorId)
			.executeTakeFirstOrThrow();
		// A move out of the project took it first, and recorded that (#478).
		if (Number(numDeletedRows) === 0) return { kind: "not_found" };
		await recordDependencyChange(
			trx,
			"tracker_dependency_removed",
			change,
			link,
		);
		return { kind: "removed" };
	});
}
