// #556: what a conversion reads and locks before it writes, and what a member
// hears about it.

import { sql } from "kysely";
import { formatCardKey } from "../../core/tracker-key.js";
import type { DBTransaction } from "../../db/kysely.js";
import { isArchivedWork } from "../../lib/archived-projects.js";
import { selectLiveLinks } from "../../lib/work-item-dependencies.js";

export type ItemType = "task" | "subtask" | "epic";
export type Group = { title: string; rows: string[] };

/** Locked cards of the workspace; NOWAIT, so run it in `retryWhileBusy`. */
function lockCards(trx: DBTransaction, workspaceId: number) {
	return trx
		.selectFrom("cards as c")
		.select([
			"c.id",
			"c.key_number",
			"c.title",
			"c.item_type",
			"c.version",
			"c.project_id",
			"c.epic_id",
			"c.phase_id",
			"c.sprint_id",
			"c.parent_id",
			"c.column_id",
			"c.time_source",
			"c.status_id",
			"c.deleted_at",
		])
		.where("c.workspace_id", "=", workspaceId)
		.orderBy("c.id")
		.forNoKeyUpdate()
		.noWait();
}

export type Card = Awaited<
	ReturnType<ReturnType<typeof lockCards>["executeTakeFirstOrThrow"]>
>;

export const lockByKey = (
	trx: DBTransaction,
	workspaceId: number,
	keyNumber: number,
) =>
	lockCards(trx, workspaceId)
		.where("c.key_number", "=", keyNumber)
		.where("c.deleted_at", "is", null)
		.executeTakeFirst();

export const lockById = (trx: DBTransaction, workspaceId: number, id: number) =>
	lockCards(trx, workspaceId)
		.where("c.id", "=", id)
		.where("c.deleted_at", "is", null)
		.executeTakeFirst();

/** The Tasks of an Epic, also the deleted ones. */
export const lockByEpic = (
	trx: DBTransaction,
	workspaceId: number,
	epicId: number,
) => lockCards(trx, workspaceId).where("c.epic_id", "=", epicId).execute();

/** Also the deleted ones, which can come back. */
export const lockSubtasks = (
	trx: DBTransaction,
	workspaceId: number,
	taskId: number,
) => lockCards(trx, workspaceId).where("c.parent_id", "=", taskId).execute();

/** The live Epics, Tasks and Subtasks of a project. */
export const lockProjectWork = (
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
) =>
	lockCards(trx, workspaceId)
		.where(
			sql<boolean>`COALESCE(c.project_id, (SELECT t.project_id FROM cards AS t
				WHERE t.id = c.parent_id)) = ${projectId}`,
		)
		.where("c.deleted_at", "is", null)
		.execute();

export async function onAgentBoard(
	trx: DBTransaction,
	card: Pick<Card, "column_id">,
): Promise<boolean> {
	if (card.column_id === null) return false;
	// Retired columns too: a card on a retired agent board column stays fixed.
	const column = await trx
		.selectFrom("columns")
		.select("board_id")
		.where("id", "=", card.column_id)
		.executeTakeFirst();
	return column?.board_id != null;
}

const hours = (minutes: number) =>
	minutes < 60
		? `${minutes}m`
		: `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;

/** The names a preview shows, read for one workspace. */
export async function namesOf(trx: DBTransaction, workspaceId: number) {
	const workspace = await trx
		.selectFrom("workspaces")
		.select("name")
		.where("id", "=", workspaceId)
		.executeTakeFirstOrThrow();
	const key = (card: Pick<Card, "key_number">) =>
		formatCardKey(workspace.name, card.key_number) ?? "";
	const ref = (card: Pick<Card, "key_number" | "title">) =>
		`${key(card)} ${card.title}`;
	return {
		key,
		ref,
		async card(id: number | null): Promise<string | null> {
			if (id === null) return null;
			const row = await trx
				.selectFrom("cards")
				.select(["key_number", "title"])
				.where("id", "=", id)
				.where("deleted_at", "is", null)
				.executeTakeFirst();
			return row ? ref(row) : null;
		},
		async project(id: number | null): Promise<string | null> {
			if (id === null) return null;
			const row = await trx
				.selectFrom("tracker_projects")
				.select("name")
				.where("id", "=", id)
				.executeTakeFirst();
			return row?.name ?? null;
		},
		async phase(id: number | null): Promise<string | null> {
			if (id === null) return null;
			const row = await trx
				.selectFrom("tracker_phases")
				.select("name")
				.where("id", "=", id)
				.where("deleted_at", "is", null)
				.executeTakeFirst();
			return row?.name ?? null;
		},
		async column(id: number | null) {
			if (id === null) return null;
			return (
				(await trx
					.selectFrom("columns")
					.select(["title", "wip_limit"])
					.where("id", "=", id)
					.where("retired_at", "is", null)
					.executeTakeFirst()) ?? null
			);
		},
		/** The links of a Task, as the preview lists them. */
		async links(card: Card) {
			if (card.project_id === null) return [];
			const links = await selectLiveLinks(trx, card.project_id)
				.where((eb) =>
					eb.or([
						eb("d.predecessor_id", "=", card.id),
						eb("d.successor_id", "=", card.id),
					]),
				)
				.execute();
			return links.map((link) => {
				const blocks = link.predecessorId === card.id;
				const other = ref({
					key_number: blocks
						? link.successorKeyNumber
						: link.predecessorKeyNumber,
					title: blocks ? link.successorTitle : link.predecessorTitle,
				});
				return { link, line: `${blocks ? "Blocks" : "Blocked by"}: ${other}` };
			});
		},
		/** Stored estimates stay; `null` when the project hides them. */
		async estimate(card: Card, projectId: number | null) {
			if (projectId === null) return null;
			const enabled = await trx
				.selectFrom("tracker_projects")
				.select("time_estimates_enabled")
				.where("id", "=", projectId)
				.executeTakeFirst();
			if (!enabled?.time_estimates_enabled) return null;
			const { rows } = await sql<{ minutes: number | null }>`
				SELECT minutes FROM card_estimate(${card.id})`.execute(trx);
			const minutes = rows[0]?.minutes;
			return minutes == null ? "Not estimated" : `Estimate: ${hours(minutes)}`;
		},
	};
}

export type Names = Awaited<ReturnType<typeof namesOf>>;

/** The running or planned sprint a card is in; an ended one is left behind. */
export async function currentSprint(trx: DBTransaction, id: number | null) {
	if (id === null) return null;
	return (
		(await trx
			.selectFrom("tracker_sprints")
			.select(["id", "name"])
			.where("id", "=", id)
			.where("ended_at", "is", null)
			.where("deleted_at", "is", null)
			.executeTakeFirst()) ?? null
	);
}

/** A warning when `added` more Tasks put the column over its WIP limit. */
export async function overLimit(
	trx: DBTransaction,
	names: Names,
	columnId: number | null,
	added: number,
): Promise<string | null> {
	const column = await names.column(columnId);
	if (columnId === null || column?.wip_limit == null) return null;
	const { n } = await trx
		.selectFrom("cards")
		.select(sql<number>`count(*)::int`.as("n"))
		.where("column_id", "=", columnId)
		.where("item_type", "=", "task")
		.where(sql<boolean>`NOT ${isArchivedWork("cards")}`)
		.where("deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	return n + added > column.wip_limit
		? `${column.title} goes over its WIP limit of ${column.wip_limit}.`
		: null;
}

export const group = (title: string, rows: (string | null)[]): Group[] => {
	const shown = rows.filter((row): row is string => row !== null);
	return shown.length ? [{ title, rows: shown }] : [];
};
