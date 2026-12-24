// #409: the Tasks of an ended sprint, from its log alone. Cards are never read,
// so nothing that happens to them later changes a sprint's history.
import { formatCardKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import type { EstimateFigures } from "../../lib/work-item-estimates.js";

export type SprintHistoryTask = {
	id: number;
	key: string | null;
	title: string;
	/** In the sprint when it started, and not added later. */
	fromStart: boolean;
	outcome: "completed" | "canceled" | "removed" | "moved_on";
	/** The sprint a Task moved on to; null for "No sprint". */
	destination: string | null;
	/** As it started or joined, and its last one here; null like the sprint's. */
	estimate: { from: EstimateFigures; to: EstimateFigures } | null;
};

export type SprintHistory = {
	tasks: SprintHistoryTask[];
	/**
	 * The original scope as the sprint started, and what stayed and was not
	 * canceled as it ended. Null when nothing was estimated, or estimates were
	 * off all the time.
	 */
	estimate: { start: EstimateFigures; end: EstimateFigures } | null;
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
			"estimate_minutes",
			"estimate_missing",
		])
		.where("sprint_id", "=", sprintId)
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

/** Its estimates in order, without one saved while the sprint already ended. */
function estimatesOf(rows: LogRow[]): EstimateFigures[] {
	const end = rows.findIndex(
		({ kind }) => kind === "closed" || kind === "moved_on",
	);
	return (end === -1 ? rows : rows.slice(0, end)).flatMap(
		({ kind, estimate_minutes: minutes, estimate_missing: missing }) => {
			if (missing !== null) return [{ minutes, missing }];
			const joins = kind === "in_scope" || kind === "added";
			return joins ? [{ minutes: null, missing: 1 }] : [];
		},
	);
}

/** The known time of these estimates, and how many lack some. */
function total(estimates: EstimateFigures[]): EstimateFigures {
	const known = estimates.flatMap(({ minutes }) => minutes ?? []);
	return {
		minutes: known.length > 0 ? known.reduce((a, b) => a + b, 0) : null,
		missing: estimates.filter(({ missing }) => missing > 0).length,
	};
}

function toTask(all: LogRow[], estimated: boolean): SprintHistoryTask {
	// An estimate never decides how a Task ended (E6.4).
	const rows = all.filter(({ kind }) => kind !== "estimated");
	const last = rows[rows.length - 1];
	const estimates = estimatesOf(all);
	return {
		id: last.card_id,
		key: formatCardKey(last.workspace_name, last.key_number),
		title: last.title,
		fromStart: rows[0].kind === "in_scope",
		outcome: outcomeOf(rows),
		destination: last.destination_name,
		estimate: estimated
			? { from: estimates[0], to: estimates[estimates.length - 1] }
			: null,
	};
}

/**
 * One row per Task: those from the start, then the others as they first joined.
 * `null` unless the sprint has ended in a live project of this workspace.
 */
export async function sprintHistory(
	workspaceId: number,
	sprintId: number,
): Promise<SprintHistory | null> {
	const ended = await db
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select("s.estimates_used")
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
	const logs = [...byTask.values()];
	const estimated =
		ended.estimates_used &&
		logs.some((rows) =>
			estimatesOf(rows).some(({ minutes }) => minutes !== null),
		);
	const tasks = logs.map((rows) => toTask(rows, estimated));
	const sum = (
		which: "from" | "to",
		counts: (t: SprintHistoryTask) => boolean,
	) =>
		total(
			tasks.flatMap((task) =>
				task.estimate && counts(task) ? [task.estimate[which]] : [],
			),
		);
	return {
		tasks,
		estimate: estimated
			? {
					start: sum("from", ({ fromStart }) => fromStart),
					end: sum(
						"to",
						({ outcome }) => outcome === "completed" || outcome === "moved_on",
					),
				}
			: null,
	};
}
