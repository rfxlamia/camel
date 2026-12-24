// #406: writes and reads of finish-to-start links between a project's tasks.
import type { AuthUser } from "../../auth.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { busyRetryDelay } from "./tracker-busy-retry.js";
import {
	type DependencyLink,
	wouldCreateCycle,
} from "./tracker-dependency-graph.js";
import { liveProject } from "./tracker-milestones.js";

const MAX_ATTEMPTS = 20;
const LOCK_NOT_AVAILABLE = "55P03";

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

/** Links whose two tasks are both live and still in the project. */
export function selectLiveLinks(dbExec: DBExecutor, projectId: number) {
	return dbExec
		.selectFrom("tracker_dependencies as d")
		.innerJoin("cards as p", "p.id", "d.predecessor_id")
		.innerJoin("cards as s", "s.id", "d.successor_id")
		.select([
			"d.predecessor_id as predecessorId",
			"d.successor_id as successorId",
			"p.title as predecessorTitle",
			"s.title as successorTitle",
		])
		.where("d.project_id", "=", projectId)
		.where("p.project_id", "=", projectId)
		.where("s.project_id", "=", projectId)
		.where("p.deleted_at", "is", null)
		.where("s.deleted_at", "is", null)
		.orderBy("d.predecessor_id")
		.orderBy("d.successor_id");
}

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

async function recordChange(
	trx: DBTransaction,
	eventType: "tracker_dependency_added" | "tracker_dependency_removed",
	change: LinkChange,
	titles: { predecessor: string; successor: string },
): Promise<void> {
	const { actor, workspaceId, projectId, predecessorId, successorId } = change;
	await recordActivity(trx, actor, workspaceId, eventType, {
		cardId: successorId,
		payload: {
			projectId,
			predecessorId,
			successorId,
			cardTitle: titles.successor,
			predecessorTitle: titles.predecessor,
		},
	});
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
	await recordChange(trx, "tracker_dependency_added", change, {
		predecessor: predecessor.title,
		successor: successor.title,
	});
	return { kind: "added" };
}

export async function addDependency(change: LinkChange): Promise<AddResult> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await db
				.transaction()
				.execute((trx) => addInTransaction(trx, change));
		} catch (error) {
			if ((error as { code?: string }).code !== LOCK_NOT_AVAILABLE) throw error;
			if (attempt === MAX_ATTEMPTS) return { kind: "busy" };
			await busyRetryDelay();
		}
	}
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
		await trx
			.deleteFrom("tracker_dependencies")
			.where("predecessor_id", "=", predecessorId)
			.where("successor_id", "=", successorId)
			.execute();
		await recordChange(trx, "tracker_dependency_removed", change, {
			predecessor: link.predecessorTitle,
			successor: link.successorTitle,
		});
		return { kind: "removed" };
	});
}
