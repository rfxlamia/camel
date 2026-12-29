import { sql } from "kysely"; // #557: which dependencies of restored Tasks are still valid.
import type { DBTransaction } from "../../db/kysely.js";
import { selectLiveLinks } from "../../lib/work-item-dependencies.js";
import type { Names } from "./tracker-convert-read.js";
import { wouldCreateCycle } from "./tracker-dependency-graph.js";
import { readCards } from "./tracker-restore-read.js";

export type DeadLink = {
	projectId: number;
	predecessorId: number;
	successorId: number;
	predecessorTitle: string;
	successorTitle: string;
	line: string;
};

type RestoredTask = { id: number; projectId: number | null };

/**
 * The links that must go: the two ends are no longer Tasks of one project, or
 * the graph changed while the Task was away and the link would close a cycle.
 * A link whose other end stays deleted is left for that restore.
 */
export async function deadLinks(
	trx: DBTransaction,
	workspaceId: number,
	names: Names,
	tasks: RestoredTask[],
): Promise<DeadLink[]> {
	if (!tasks.length) return [];
	const ids = tasks.map((t) => t.id);
	const links = await trx
		.selectFrom("tracker_dependencies")
		.select(["predecessor_id", "successor_id", "project_id"])
		.where(
			sql<boolean>`(predecessor_id=ANY(${ids}::int[]) OR successor_id=ANY(${ids}::int[]))`,
		)
		.orderBy("predecessor_id")
		.orderBy("successor_id")
		.execute();
	if (!links.length) return [];
	const byTask = new Map<number, typeof links>();
	for (const link of links) {
		for (const id of [link.predecessor_id, link.successor_id]) {
			const rows = byTask.get(id) ?? [];
			rows.push(link);
			byTask.set(id, rows);
		}
	}
	const endpoints = await readCards(trx, workspaceId, [...byTask.keys()]);
	const graphs = new Map<
		number,
		{ predecessorId: number; successorId: number }[]
	>();
	const restored = new Map(tasks.map((task) => [task.id, task.projectId]));
	const accepted: { predecessorId: number; successorId: number }[] = [];
	const seen = new Set<string>();
	const dead: DeadLink[] = [];
	for (const task of tasks) {
		for (const link of byTask.get(task.id) ?? []) {
			const pair = `${link.predecessor_id}:${link.successor_id}`;
			if (seen.has(pair)) continue;
			seen.add(pair);
			const predecessor = endpoints.get(link.predecessor_id);
			const successor = endpoints.get(link.successor_id);
			if (!predecessor || !successor) continue;
			const ends = [predecessor, successor];
			// One that comes back outside the project of the link has left it.
			const left = ends.some(
				(end) =>
					restored.has(end.id) && restored.get(end.id) !== link.project_id,
			);
			if (
				!left &&
				ends.some((end) => end.deleted_at && !restored.has(end.id))
			) {
				continue;
			}
			const together = ends.every((end) => {
				const projectId = restored.has(end.id)
					? restored.get(end.id)
					: end.project_id;
				return end.item_type === "task" && projectId === link.project_id;
			});
			const next = {
				predecessorId: predecessor.id,
				successorId: successor.id,
			};
			if (together && !graphs.has(link.project_id))
				graphs.set(
					link.project_id,
					await selectLiveLinks(trx, link.project_id).execute(),
				);
			const live = graphs.get(link.project_id) ?? [];
			if (
				together &&
				!wouldCreateCycle(
					[...live, ...accepted],
					next.predecessorId,
					next.successorId,
				)
			) {
				accepted.push(next);
				continue;
			}
			dead.push({
				...next,
				projectId: link.project_id,
				predecessorTitle: predecessor.title,
				successorTitle: successor.title,
				line: `Dependency: ${names.ref(predecessor)} no longer blocks ${names.ref(successor)}`,
			});
		}
	}
	return dead;
}
