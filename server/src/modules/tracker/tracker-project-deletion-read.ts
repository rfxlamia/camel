// #564: what deleting a project shows before it writes anything: how much work is
// in it, what the Tasks lose that stay in the workspace, and one token for both
// choices.
import { sql } from "kysely";
import type { DBTransaction } from "../../db/kysely.js";
import type { MappingRead } from "../../lib/column-mapping.js";
import { previewToken } from "../../lib/project-move-read.js";
import {
	type Group,
	group,
	type Names,
	namesOf,
} from "./tracker-convert-read.js";
import { readColumnReturn } from "./tracker-project-delete-columns.js";

export type ProjectDeletionPreview = {
	token: string;
	archived: boolean;
	counts: { epics: number; tasks: number; subtasks: number };
	/** Lost by the Tasks when they stay in the workspace. */
	losses: Group[];
	/** Work on an agent board, which cannot go to Trash with the project. */
	trashBlocked?: string[];
	/** When Tasks that stay sit on columns of the project (#472). */
	columns?: NonNullable<MappingRead["preview"]>;
};

/** The live Epics, Tasks and Subtasks of a project. */
const liveWorkOf = (
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
) =>
	trx
		.selectFrom("cards as c")
		.leftJoin("cards as t", "t.id", "c.parent_id")
		.where("c.workspace_id", "=", workspaceId)
		.where(sql<boolean>`COALESCE(c.project_id, t.project_id) = ${projectId}`)
		.where("c.deleted_at", "is", null);

/** The links that go when the live Tasks leave the project. */
export const linksOfLiveTasks = (projectId: number) => sql<boolean>`
	d.project_id = ${projectId} AND EXISTS (SELECT 1 FROM cards AS live
		WHERE live.id IN (d.predecessor_id, d.successor_id)
			AND live.deleted_at IS NULL)`;

const counted = (name: string, tasks: number) =>
	`${name} (${tasks} ${tasks === 1 ? "Task" : "Tasks"})`;

async function readLosses(
	trx: DBTransaction,
	names: Names,
	projectId: number,
	estimates: boolean,
): Promise<Group[]> {
	const live = sql<number>`count(c.id)::int`.as("tasks");
	const [epics, phases, sprints, links] = [
		await trx
			.selectFrom("cards as e")
			.leftJoin("cards as c", (join) =>
				join.onRef("c.epic_id", "=", "e.id").on("c.deleted_at", "is", null),
			)
			.select(["e.key_number", "e.title", live])
			.where("e.project_id", "=", projectId)
			.where("e.item_type", "=", "epic")
			.where("e.deleted_at", "is", null)
			.groupBy("e.id")
			.orderBy("e.id")
			.execute(),
		await trx
			.selectFrom("tracker_phases as ph")
			.leftJoin("cards as c", (join) =>
				join.onRef("c.phase_id", "=", "ph.id").on("c.deleted_at", "is", null),
			)
			.select(["ph.name", live])
			.where("ph.project_id", "=", projectId)
			.where("ph.deleted_at", "is", null)
			.groupBy("ph.id")
			.orderBy("ph.position")
			.orderBy("ph.id")
			.execute(),
		await trx
			.selectFrom("tracker_sprints as s")
			.innerJoin("cards as c", "c.sprint_id", "s.id")
			.select(["s.name", live])
			.where("s.project_id", "=", projectId)
			.where("c.deleted_at", "is", null)
			.groupBy("s.id")
			.orderBy("s.id")
			.execute(),
		await trx
			.selectFrom("tracker_dependencies as d")
			.innerJoin("cards as p", "p.id", "d.predecessor_id")
			.innerJoin("cards as s", "s.id", "d.successor_id")
			.select([
				"p.key_number as from_key",
				"p.title as from_title",
				"p.deleted_at as from_deleted",
				"s.key_number as to_key",
				"s.title as to_title",
				"s.deleted_at as to_deleted",
			])
			.where(linksOfLiveTasks(projectId))
			.orderBy("d.predecessor_id")
			.orderBy("d.successor_id")
			.execute(),
	];
	const end = (key_number: number | null, title: string, deleted: unknown) =>
		`${names.ref({ key_number, title })}${deleted ? " (in Trash)" : ""}`;
	return [
		...group(
			"Epics",
			epics.map((epic) => counted(names.ref(epic), epic.tasks)),
		),
		...group(
			"Phases",
			phases.map(({ name, tasks }) => counted(name, tasks)),
		),
		...group(
			"Sprints",
			sprints.map(({ name, tasks }) => counted(name, tasks)),
		),
		...group(
			"Dependencies",
			links.map(
				(link) =>
					`${end(link.from_key, link.from_title, link.from_deleted)} blocks ${end(link.to_key, link.to_title, link.to_deleted)}`,
			),
		),
		...group(
			"Estimates",
			estimates ? ["Tasks without a project do not show them"] : [],
		),
	];
}

/** Writes nothing. The workspace is locked, so that the answer holds together. */
export async function readProjectDeletion(
	trx: DBTransaction,
	workspaceId: number,
	project: {
		id: number;
		archived_at: Date | null;
		time_estimates_enabled: boolean;
	},
) {
	const names = await namesOf(trx, workspaceId);
	const work = await liveWorkOf(trx, workspaceId, project.id)
		.leftJoin("columns as col", "col.id", "c.column_id")
		.select([
			"c.id",
			"c.key_number",
			"c.title",
			"c.item_type",
			"c.parent_id",
			"c.epic_id",
			"c.phase_id",
			"c.sprint_id",
			"col.board_id",
		])
		.orderBy("c.id")
		.execute();
	const columnReturn = await readColumnReturn(trx, workspaceId, project.id);
	const count = (type: string) =>
		work.filter((card) => card.item_type === type).length;
	const counts = {
		epics: count("epic"),
		tasks: count("task"),
		subtasks: count("subtask"),
	};
	const losses = await readLosses(
		trx,
		names,
		project.id,
		project.time_estimates_enabled && counts.tasks > 0,
	);
	const blocked = work.filter((card) => card.board_id !== null).map(names.ref);
	const columns = columnReturn?.deletion.columns;
	const preview: ProjectDeletionPreview = {
		token: previewToken({
			work: work.map((card) => [
				card.id,
				card.parent_id,
				card.epic_id,
				card.phase_id,
				card.sprint_id,
			]),
			losses,
			blocked,
			columns: columnReturn?.deletion.token,
		}),
		archived: project.archived_at !== null,
		counts,
		losses,
		...(blocked.length > 0 && { trashBlocked: blocked }),
		...(columns && { columns }),
	};
	return { preview, columnReturn, names };
}
