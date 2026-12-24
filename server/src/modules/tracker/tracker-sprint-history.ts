// #409: the Tasks of an ended sprint, from its log alone. Cards are never read,
// so nothing that happens to them later changes a sprint's history.
import { formatCardKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";

export type SprintHistoryTask = {
	id: number;
	key: string | null;
	title: string;
	/** In the sprint when it started, and not added later. */
	fromStart: boolean;
	outcome: "completed" | "canceled" | "removed" | "moved_on";
	/** The sprint a Task moved on to; null for "No sprint". */
	destination: string | null;
};

const readLog = (sprintId: number) =>
	db
		.selectFrom("tracker_sprint_events")
		.select([
			"card_id",
			"kind",
			"title",
			"key_number",
			"workspace_name",
			"destination_name",
		])
		.where("sprint_id", "=", sprintId)
		// An estimate can still change while the sprint ends; no outcome does.
		.where("kind", "<>", "estimated")
		.orderBy("id")
		.execute();
type LogRow = Awaited<ReturnType<typeof readLog>>[number];

/** The last row of a Task decides; one that stayed ends as its last status. */
function outcomeOf(rows: LogRow[]): SprintHistoryTask["outcome"] {
	const last = rows[rows.length - 1].kind;
	if (last === "removed" || last === "moved_on") return last;
	const canceled = rows.map((row) => row.kind).lastIndexOf("canceled");
	const completed = rows.map((row) => row.kind).lastIndexOf("completed");
	return canceled > completed ? "canceled" : "completed";
}

function toTask(rows: LogRow[]): SprintHistoryTask {
	const last = rows[rows.length - 1];
	return {
		id: last.card_id,
		key: formatCardKey(last.workspace_name, last.key_number),
		title: last.title,
		fromStart: rows[0].kind === "in_scope",
		outcome: outcomeOf(rows),
		destination: last.destination_name,
	};
}

/**
 * One row per Task: those from the start, then the others as they first joined.
 * `null` unless the sprint has ended in a live project of this workspace.
 */
export async function sprintHistory(
	workspaceId: number,
	sprintId: number,
): Promise<SprintHistoryTask[] | null> {
	const ended = await db
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select("s.id")
		.where("s.id", "=", sprintId)
		.where("s.ended_at", "is not", null)
		.where("p.workspace_id", "=", workspaceId)
		.where("p.deleted_at", "is", null)
		.executeTakeFirst();
	if (!ended) return null;
	// A Map keeps the order in which its keys came first.
	const byTask = new Map<number, LogRow[]>();
	for (const row of await readLog(sprintId)) {
		byTask.set(row.card_id, [...(byTask.get(row.card_id) ?? []), row]);
	}
	return [...byTask.values()].map(toTask);
}
